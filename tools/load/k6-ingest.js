import http from "k6/http";
import { check } from "k6";
import { uuidv4 } from "https://jslib.k6.io/k6-utils/1.4.0/index.js";

// Ingest load: constant arrival rate against POST /v1/events.
//   RELAY_API_KEY=rk_live_... k6 run tools/load/k6-ingest.js
//   RATE=500 DURATION=2m VUS=100 k6 run tools/load/k6-ingest.js
const RATE = Number(__ENV.RATE ?? 200);
const VUS = Number(__ENV.VUS ?? 50);
const BASE = __ENV.API_URL ?? "http://127.0.0.1:3000";

export const options = {
  scenarios: {
    ingest: {
      executor: "constant-arrival-rate",
      rate: RATE,
      timeUnit: "1s",
      duration: __ENV.DURATION ?? "60s",
      preAllocatedVUs: VUS,
      maxVUs: VUS * 4,
    },
  },
  thresholds: {
    http_req_failed: ["rate<0.01"],
    http_req_duration: ["p(95)<300", "p(99)<750"],
  },
};

export function setup() {
  if (!__ENV.RELAY_API_KEY) {
    throw new Error("RELAY_API_KEY is required");
  }
  return { base: BASE };
}

export default function (data) {
  const payload = JSON.stringify({
    type: __ENV.EVENT_TYPE ?? "load.test",
    payload: { vu: __VU, iteration: __ITER, at: Date.now() },
  });

  const response = http.post(`${data.base}/v1/events`, payload, {
    headers: {
      authorization: `Bearer ${__ENV.RELAY_API_KEY}`,
      "content-type": "application/json",
      "idempotency-key": uuidv4(),
    },
    tags: { endpoint: "ingest" },
  });

  check(response, {
    "accepted (202/200)": (result) => result.status === 202 || result.status === 200,
  });
}
