import type { SVGProps } from "react";

import { T3_WORDMARK_PATH } from "./t3WordmarkPath";

/** The Par3 mark, a lowercase p with a superscript 3, for icon-sized slots. */
export function T3Wordmark(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...props} viewBox="28.16 18.8 73.97 89.8" xmlns="http://www.w3.org/2000/svg">
      <path
        d="M28.16 108.6V47.35H39.07V52.63H40.66Q42.15 50.08 45.32 48.1Q48.49 46.12 54.38 46.12Q59.66 46.12 64.15 48.72Q68.64 51.31 71.37 56.33Q74.1 61.34 74.1 68.47V69.88Q74.1 77.01 71.37 82.02Q68.64 87.04 64.15 89.64Q59.66 92.23 54.38 92.23Q50.42 92.23 47.74 91.31Q45.06 90.38 43.43 88.93Q41.8 87.48 40.83 85.98H39.25V108.6ZM51.04 82.55Q56.23 82.55 59.62 79.25Q63.01 75.95 63.01 69.62V68.74Q63.01 62.4 59.58 59.1Q56.14 55.8 51.04 55.8Q45.94 55.8 42.5 59.1Q39.07 62.4 39.07 68.74V69.62Q39.07 75.95 42.5 79.25Q45.94 82.55 51.04 82.55Z"
        fill="currentColor"
      />
      <path
        d="M89.98 51.64Q86.35 51.64 83.54 50.36Q80.74 49.07 79.15 46.65Q77.56 44.24 77.56 40.93V40.1H83.45V40.74Q83.45 43.32 85.25 44.86Q87.04 46.4 89.98 46.4Q92.97 46.4 94.61 44.97Q96.24 43.55 96.24 41.39V40.93Q96.24 39.45 95.5 38.53Q94.77 37.61 93.53 37.18Q92.28 36.74 90.72 36.74H84.28V30.3L94.68 24.78V24.04H78.39V18.8H101.21V26.62L91.5 31.77V32.51H93.2Q95.37 32.51 97.41 33.38Q99.46 34.26 100.79 36.07Q102.13 37.89 102.13 40.79V41.34Q102.13 44.47 100.61 46.79Q99.09 49.11 96.35 50.38Q93.62 51.64 89.98 51.64Z"
        fill="currentColor"
      />
    </svg>
  );
}

/** The "par³" wordmark, for places that name the product. */
export function Par3Wordmark(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...props} viewBox="0 0 114.8 60" xmlns="http://www.w3.org/2000/svg">
      <path d={T3_WORDMARK_PATH} fill="currentColor" />
    </svg>
  );
}
