// Points the Printful store's single webhook at the API. This REPLACES any
// existing webhook configuration, so it prints the current one and needs --yes.
// The token needs the "store webhooks" scope.
//   PRINTFUL_API_KEY=... PRINTFUL_WEBHOOK_SECRET=... node scripts/register-printful-webhook.mjs [--yes]
const {
  PRINTFUL_API_KEY,
  PRINTFUL_WEBHOOK_SECRET,
  PRINTFUL_STORE_ID,
  API_URL = "https://api-directory.eisenhower.school",
} = process.env;
if (!PRINTFUL_API_KEY || !PRINTFUL_WEBHOOK_SECRET) {
  throw new Error("Set PRINTFUL_API_KEY and PRINTFUL_WEBHOOK_SECRET");
}

async function call(method, body) {
  const res = await fetch("https://api.printful.com/webhooks", {
    method,
    headers: {
      Authorization: `Bearer ${PRINTFUL_API_KEY}`,
      "Content-Type": "application/json",
      ...(PRINTFUL_STORE_ID ? { "X-PF-Store-Id": PRINTFUL_STORE_ID } : {}),
    },
    body: body && JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`Printful ${res.status}: ${await res.text()}`);
  return (await res.json()).result;
}

const current = await call("GET");
// Origin only: the full URL carries a secret.
console.log("Current webhook:", current.url ? new URL(current.url).origin : "(none)", current.types ?? []);
if (!process.argv.includes("--yes")) {
  console.log("Dry run. Add --yes to register.");
} else {
  const result = await call("POST", {
    url: `${API_URL}/store-webhooks/printful?s=${encodeURIComponent(PRINTFUL_WEBHOOK_SECRET)}`,
    types: ["package_shipped", "order_failed", "order_canceled", "order_put_hold", "order_remove_hold"],
  });
  console.log("Registered:", result.types);
}
