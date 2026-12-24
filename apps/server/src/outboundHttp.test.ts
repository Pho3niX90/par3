import * as NodeHttp2 from "node:http2";
// oxlint-disable-next-line effecttsgo/node-builtin-import -- the HTTP/1.1 fallback needs a plain local server.
import * as NodeHttp from "node:http";
import * as NodeNet from "node:net";
import * as NodeTls from "node:tls";
import { it } from "@effect/vitest";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Effect from "effect/Effect";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as HttpClient from "effect/http/HttpClient";
import * as Undici from "undici";
import { afterAll, afterEach, beforeAll, describe, expect, vi } from "vite-plus/test";

import {
  builtinFetchUsesHttp2,
  ignoreMacosTypeOfServiceEinval,
  installHttp1FetchDispatcher,
  keepOutboundFetchOnHttp1,
  trustSystemCertificates,
} from "./outboundHttp.ts";

// Non-secret, self-signed 127.0.0.1 certificate, valid until 2126; ALPN h2 requires TLS.
const TEST_KEY = `-----BEGIN PRIVATE KEY-----
MIGHAgEAMBMGByqGSM49AgEGCCqGSM49AwEHBG0wawIBAQQg3EwCztQysKTvzdcR
g0LWq+axzUd4tHi9PyMdqh7PlGShRANCAARfQpoLgv/tOsHWCLriDza7Ruaey2b7
mR/nS6mLu6W7+agkEqDm0mE3F/ngpPjL4Jj0IGadeMcKNKFRSBgiLdfn
-----END PRIVATE KEY-----
`;
const TEST_CERT = `-----BEGIN CERTIFICATE-----
MIIBsDCCAVagAwIBAgIUWbn2Wt5kTxii1UU57NJMt/wTaUgwCgYIKoZIzj0EAwIw
JDEiMCAGA1UEAwwZdDNjb2RlIG91dGJvdW5kIGh0dHAgdGVzdDAgFw0yNjEwMTEy
MjQyMzZaGA8yMTI2MDkxNzIyNDIzNlowJDEiMCAGA1UEAwwZdDNjb2RlIG91dGJv
dW5kIGh0dHAgdGVzdDBZMBMGByqGSM49AgEGCCqGSM49AwEHA0IABF9CmguC/+06
wdYIuuIPNrtG5p7LZvuZH+dLqYu7pbv5qCQSoObSYTcX+eCk+MvgmPQgZp14xwo0
oVFIGCIt1+ejZDBiMB0GA1UdDgQWBBSsekAc30Q/zdIE/tvVDQKJL5oiCDAfBgNV
HSMEGDAWgBSsekAc30Q/zdIE/tvVDQKJL5oiCDAPBgNVHRMBAf8EBTADAQH/MA8G
A1UdEQQIMAaHBH8AAAEwCgYIKoZIzj0EAwIDSAAwRQIgebUrkyP56242EJB7nCV7
A+Ke/q0rNPya3fjQa9O5B+kCIQC1SfmdNaFcNJ4JINlus4FfrRnfKiADS2MIJR9f
99BN0A==
-----END CERTIFICATE-----
`;

const server = NodeHttp2.createSecureServer(
  { allowHTTP1: true, key: TEST_KEY, cert: TEST_CERT },
  (request, response) => response.end(request.httpVersion),
);
let origin = "";
const defaultCaCertificates = NodeTls.getCACertificates("default");
const defaultDispatcher = Undici.getGlobalDispatcher();
const proxyNamesAreCaseSensitive = HostProcess.Platform.defaultValue() !== "win32";
const defaultAttemptTimeout = NodeNet.getDefaultAutoSelectFamilyAttemptTimeout();

beforeAll(async () => {
  NodeTls.setDefaultCACertificates([...defaultCaCertificates, TEST_CERT]);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  origin = `https://127.0.0.1:${(server.address() as NodeNet.AddressInfo).port}/`;
});

afterEach(() => {
  vi.unstubAllEnvs();
  Undici.setGlobalDispatcher(defaultDispatcher);
  NodeNet.setDefaultAutoSelectFamilyAttemptTimeout(defaultAttemptTimeout);
});

afterAll(async () => {
  NodeTls.setDefaultCACertificates(defaultCaCertificates);
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

const versionViaGlobalDispatcher = async () => (await Undici.request(origin)).body.text();

const versionViaBuiltinFetch = () =>
  HttpClient.get(origin).pipe(
    Effect.flatMap((response) => response.text),
    Effect.provide(FetchHttpClient.layer),
  );

const listenHttpServer = Effect.fn("outboundHttp.test.listen")(function* (server: NodeHttp.Server) {
  yield* Effect.acquireRelease(
    Effect.promise(() => new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))),
    () => Effect.promise(() => server[Symbol.asyncDispose]()),
  );
  return (server.address() as NodeNet.AddressInfo).port;
});

describe("installHttp1FetchDispatcher", () => {
  it.live.each(["http_proxy", "all_proxy"])(
    "uses %s for Connect HTTP requests and keeps loopback requests local",
    (variable) =>
      Effect.gen(function* () {
        const targetPort = yield* listenHttpServer(
          NodeHttp.createServer((request, response) => response.end(request.url)),
        );
        const connections: Array<string | undefined> = [];
        const proxyPort = yield* listenHttpServer(
          NodeHttp.createServer((request, response) => {
            connections.push(request.url);
            response.end(new URL(request.url!).pathname);
          }),
        );
        if (proxyNamesAreCaseSensitive) {
          vi.stubEnv(variable.toUpperCase(), "http://127.0.0.1:1");
          vi.stubEnv("NO_PROXY", "*");
        }
        vi.stubEnv("http_proxy", "");
        vi.stubEnv("https_proxy", "");
        vi.stubEnv("all_proxy", "");
        vi.stubEnv(variable, `http://127.0.0.1:${proxyPort}`);
        vi.stubEnv("no_proxy", "");
        Undici.setGlobalDispatcher(new Undici.Agent());

        keepOutboundFetchOnHttp1();

        const relayUrl = `http://relay.example.test:${targetPort}/.well-known/t3/environment`;
        expect(
          yield* HttpClient.get(relayUrl).pipe(Effect.flatMap((response) => response.text)),
        ).toBe("/.well-known/t3/environment");
        expect(
          yield* HttpClient.get(`http://127.0.0.1:${targetPort}/ready`).pipe(
            Effect.flatMap((response) => response.text),
          ),
        ).toBe("/ready");
        expect(connections).toEqual([relayUrl]);
      }).pipe(Effect.provide(FetchHttpClient.layer)),
  );

  it.live("keeps the server usable when a proxy variable is malformed", () =>
    Effect.gen(function* () {
      for (const name of ["http_proxy", "https_proxy", "all_proxy"]) {
        vi.stubEnv(name, "http://");
      }
      Undici.setGlobalDispatcher(new Undici.Agent());

      keepOutboundFetchOnHttp1();

      expect(yield* versionViaBuiltinFetch()).toBe("1.1");
    }),
  );

  it.live("sends Connect HTTPS requests through an authenticated proxy", () =>
    Effect.gen(function* () {
      const requests: Array<{ url: string | undefined; authorization: string | undefined }> = [];
      const proxy = NodeHttp.createServer();
      proxy.on("connect", (request, socket) => {
        requests.push({ url: request.url, authorization: request.headers["proxy-authorization"] });
        // A deliberate rejection proves HTTPS reached the proxy without an external TLS server.
        socket.end("HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
      });
      const port = yield* listenHttpServer(proxy);
      vi.stubEnv("https_proxy", `http://user:p%40ss@127.0.0.1:${port}`);
      vi.stubEnv("no_proxy", "");
      Undici.setGlobalDispatcher(new Undici.Agent());

      keepOutboundFetchOnHttp1();

      yield* HttpClient.get("https://relay.example.test/health").pipe(Effect.flip);
      expect(requests).toEqual([
        { url: "relay.example.test:443", authorization: "Basic dXNlcjpwQHNz" },
      ]);
    }).pipe(Effect.provide(FetchHttpClient.layer)),
  );

  it("makes the global dispatcher negotiate HTTP/1.1 and keeps the env proxy agent", async () => {
    Undici.setGlobalDispatcher(new Undici.Agent());
    expect(await versionViaGlobalDispatcher()).toBe("2.0");

    installHttp1FetchDispatcher();
    expect(await versionViaGlobalDispatcher()).toBe("1.1");

    Undici.setGlobalDispatcher(new Undici.EnvHttpProxyAgent());
    installHttp1FetchDispatcher();
    expect(Undici.getGlobalDispatcher()).toBeInstanceOf(Undici.EnvHttpProxyAgent);
  });

  // Only bundled undici 8 (Node 26+) offers fetch h2 and can prove dispatcher replacement.
  it.effect.runIf(builtinFetchUsesHttp2(process.versions.undici))(
    "moves the built-in fetch off HTTP/2",
    () =>
      Effect.gen(function* () {
        expect(yield* versionViaBuiltinFetch()).toBe("2.0");
        installHttp1FetchDispatcher();
        expect(yield* versionViaBuiltinFetch()).toBe("1.1");
      }),
  );
});

describe("trustSystemCertificates", () => {
  it("preserves OpenSSL trust when only extra certificates are enumerable", () => {
    trustSystemCertificates({
      getCACertificates: (type) =>
        type === "system" ? [TEST_CERT] : [NodeTls.rootCertificates[0]!],
      setDefaultCACertificates: () => expect.unreachable("OpenSSL roots cannot be replaced"),
    });
  });

  it("skips an expired system CA", () => {
    vi.useFakeTimers({ toFake: ["Date"], now: Date.UTC(2127, 0, 1) });
    try {
      trustSystemCertificates({
        getCACertificates: (type) => {
          if (type === "system") return [TEST_CERT];
          return type === "default" ? [NodeTls.rootCertificates[0]!] : [];
        },
        setDefaultCACertificates: () => expect.unreachable("The only new CA has expired"),
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it.effect.each([
    { path: "Node TLS", fallback: false },
    { path: "the HTTP/1.1 proxy dispatcher", fallback: true },
  ])("trusts a system-only CA via $path", ({ fallback }) =>
    Effect.gen(function* () {
      const previous = NodeTls.getCACertificates("default");
      yield* Effect.addFinalizer(() =>
        Effect.sync(() => NodeTls.setDefaultCACertificates(previous)),
      );
      NodeTls.setDefaultCACertificates(defaultCaCertificates);
      vi.stubEnv("no_proxy", "127.0.0.1");
      Undici.setGlobalDispatcher(new Undici.EnvHttpProxyAgent());
      expect(yield* Effect.flip(versionViaBuiltinFetch())).toMatchObject({
        reason: {
          _tag: "TransportError",
          cause: { cause: { code: "DEPTH_ZERO_SELF_SIGNED_CERT" } },
        },
      });
      trustSystemCertificates({
        getCACertificates: (type) =>
          type === "system" ? [TEST_CERT] : NodeTls.getCACertificates(type),
        setDefaultCACertificates: fallback ? undefined : NodeTls.setDefaultCACertificates,
      });
      const version = yield* versionViaBuiltinFetch();
      expect(Undici.getGlobalDispatcher()).toBeInstanceOf(Undici.EnvHttpProxyAgent);
      if (fallback) expect(version).toBe("1.1");
    }).pipe(Effect.scoped),
  );
});

describe("ignoreMacosTypeOfServiceEinval", () => {
  const errnoError = (code: string) =>
    Object.assign(new Error(`setTypeOfService ${code}`), { code, syscall: "setTypeOfService" });

  it("swallows only an Error with code EINVAL on macOS", () => {
    let error: unknown = errnoError("EINVAL");
    const prototype = {
      setTypeOfService(this: NodeNet.Socket, _typeOfService: number): NodeNet.Socket {
        throw error;
      },
    };
    ignoreMacosTypeOfServiceEinval("darwin", prototype);

    const socket = new NodeNet.Socket();
    expect(prototype.setTypeOfService.call(socket, 0)).toBe(socket);

    error = errnoError("EPERM");
    expect(() => prototype.setTypeOfService.call(socket, 0)).toThrow(error);

    error = { code: "EINVAL" };
    expect(() => prototype.setTypeOfService.call(socket, 0)).toThrow();
  });
});
