// oxlint-disable-next-line effecttsgo/node-builtin-import -- Effect Crypto has no X.509 parser.
import * as NodeCrypto from "node:crypto";
import * as NodeModule from "node:module";
import * as NodeNet from "node:net";
import * as NodeTls from "node:tls";

import type * as Undici from "undici";

// undici is external to the CLI bundle; Node single-executables can load it from disk only with require.
const requireUndici = NodeModule.createRequire(import.meta.url);
export const loadUndici = () => requireUndici("undici") as typeof Undici;

/** Node 26 bundles h2-capable undici 8; Node 22/24 and Electron stay on HTTP/1.1 with 6/7. */
export const builtinFetchUsesHttp2 = (bundledUndiciVersion: string | undefined) =>
  Number.parseInt(bundledUndiciVersion ?? "", 10) >= 8;

function environmentProxyUrl(lowercaseName: string): string {
  const value = (process.env[lowercaseName] ?? process.env[lowercaseName.toUpperCase()])?.trim();
  if (!value) return "";
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `http://${value}`);
    return ["http:", "https:", "socks:", "socks5:"].includes(url.protocol) ? url.href : "";
  } catch {
    return "";
  }
}

const environmentProxies = () => {
  const fallback = environmentProxyUrl("all_proxy");
  return {
    httpProxy: environmentProxyUrl("http_proxy") || fallback,
    httpsProxy: environmentProxyUrl("https_proxy") || environmentProxyUrl("http_proxy") || fallback,
  };
};

/**
 * A dispatcher on HTTP/1.1 that uses the proxy settings of --use-env-proxy / NODE_USE_ENV_PROXY
 * when fetch does. `connect` reaches only connections made from here, never a proxy's side.
 */
export function makeHttp1Dispatcher(
  undici: typeof Undici,
  options: Pick<Undici.EnvHttpProxyAgent.Options, "connect" | "proxyTls" | "requestTls"> = {},
  // Node's agent comes from its internal undici copy, so `instanceof` against the npm class is false.
  proxy: Undici.EnvHttpProxyAgent.Options | undefined = undici.getGlobalDispatcher().constructor
    .name === "EnvHttpProxyAgent"
    ? {}
    : undefined,
): Undici.Dispatcher {
  return proxy === undefined
    ? new undici.Agent({ ...options, allowH2: false })
    : new undici.EnvHttpProxyAgent({
        ...proxy,
        ...options,
        allowH2: false,
        // ProxyAgent's connector forces h2 and ignores allowH2; replace it for HTTPS proxies.
        clientFactory: (origin) =>
          new undici.Pool(origin, { allowH2: false, connect: options.proxyTls ?? {} }),
      });
}

/**
 * Preserves the EnvHttpProxyAgent installed by --use-env-proxy / NODE_USE_ENV_PROXY. Connect's
 * server requests also need the same proxy variables as desktop downloads without the flag.
 */
export function installHttp1FetchDispatcher(
  options: Pick<Undici.EnvHttpProxyAgent.Options, "connect" | "proxyTls" | "requestTls"> = {},
): void {
  const undici = loadUndici();
  const proxies = environmentProxies();
  // Node's agent comes from its internal undici copy, so `instanceof` against the npm class is false.
  const usesEnvProxy =
    Boolean(proxies.httpProxy || proxies.httpsProxy) ||
    undici.getGlobalDispatcher().constructor.name === "EnvHttpProxyAgent";
  undici.setGlobalDispatcher(
    makeHttp1Dispatcher(
      undici,
      options,
      usesEnvProxy
        ? {
            ...proxies,
            // The local server and cloudflared metrics must never leave this machine.
            noProxy: [
              "localhost",
              "127.0.0.1",
              "[::1]",
              process.env.no_proxy ?? process.env.NO_PROXY ?? "",
            ].join(","),
          }
        : undefined,
    ),
  );
}

/** Avoids uncaught idle-timeout errors on h2 streams (https://github.com/nodejs/undici/issues/5936). */
export function keepOutboundFetchOnHttp1(): void {
  const proxies = environmentProxies();
  if (builtinFetchUsesHttp2(process.versions.undici) || proxies.httpProxy || proxies.httpsProxy) {
    installHttp1FetchDispatcher();
  }
}

// @types/node does not declare setTypeOfService yet.
type TypeOfServiceSocket = {
  setTypeOfService?: (this: NodeNet.Socket, typeOfService: number) => NodeNet.Socket;
};

// Bundled undici calls this from a socket callback without catching. On macOS,
// EINVAL after a peer reset must not exit the server over an optional QoS hint.
export function ignoreMacosTypeOfServiceEinval(
  // oxlint-disable-next-line t3code/no-global-process-runtime -- Runs before ACP dispatch without loading the Effect graph.
  platform = process.platform,
  socketPrototype: TypeOfServiceSocket = NodeNet.Socket.prototype as TypeOfServiceSocket,
): void {
  if (platform !== "darwin") return;
  const setTypeOfService = socketPrototype.setTypeOfService;
  if (typeof setTypeOfService !== "function") return;
  socketPrototype.setTypeOfService = function (...args) {
    try {
      return setTypeOfService.apply(this, args);
    } catch (error) {
      if (error instanceof Error && "code" in error && error.code === "EINVAL") return this;
      throw error;
    }
  };
}

type CaStore = {
  getCACertificates: typeof NodeTls.getCACertificates;
  setDefaultCACertificates?: typeof NodeTls.setDefaultCACertificates | undefined;
};

/** Add the OS roots that a corporate proxy or private server may rely on. */
export function trustSystemCertificates(tls: CaStore = NodeTls): void {
  const current = tls.getCACertificates("default");
  // With --use-openssl-ca only NODE_EXTRA_CA_CERTS is enumerable. Replacing it drops OpenSSL roots.
  if (current.length <= tls.getCACertificates("extra").length) return;
  const known = new Set(current);
  // oxlint-disable-next-line effecttsgo/global-date -- TLS is configured before the CLI runtime starts.
  const now = Date.now();
  // An expired issuer in the trust store can shadow a valid chain sent by the server.
  const added = tls
    .getCACertificates("system")
    .filter(
      (cert) =>
        !known.has(cert) && new NodeCrypto.X509Certificate(cert).validToDate.getTime() > now,
    );
  if (added.length === 0) return;
  const ca = [...current, ...added];
  if (tls.setDefaultCACertificates) {
    tls.setDefaultCACertificates(ca);
    return;
  }
  // Node 22.16-22.18 and 23 need fetch to carry the CAs on direct, proxy and tunneled connections.
  installHttp1FetchDispatcher({ connect: { ca }, proxyTls: { ca }, requestTls: { ca } });
}

/**
 * Node's 250 ms Happy Eyeballs attempt timeout abandons a working-but-slow IPv4
 * connect when IPv6 is advertised but unroutable, which broke the ACP registry
 * fetch. A larger `--network-family-autoselection-attempt-timeout` still wins.
 */
export function extendConnectionAttemptTimeout(): void {
  NodeNet.setDefaultAutoSelectFamilyAttemptTimeout(
    Math.max(NodeNet.getDefaultAutoSelectFamilyAttemptTimeout(), 1_000),
  );
}
