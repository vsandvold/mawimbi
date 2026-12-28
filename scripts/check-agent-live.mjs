// The agent's server as it is deployed (spec 012, goal 7): nobody gets in
// without an invitation, and nobody can ask all the time. Costs nothing, as no
// request reaches Claude. Runs daily on GitHub (live.yml). Run it by hand after a
// change to Identity in Netlify:
//
//   node scripts/check-agent-live.mjs [https://another-address]
const SITE = process.argv[2] ?? 'https://mawimbi.netlify.app';
const REQUESTS_PER_MINUTE = 20;
const LIMIT_TIMEOUT_MS = 30_000;

const { origin } = new URL(SITE);
const ask = (headers = { origin }) =>
  fetch(`${origin}/api/agent`, {
    method: 'POST',
    headers,
    body: '{"messages":[]}',
  });

let hasFailed = false;
function check(name, isRight, found) {
  console.log(
    `${isRight ? 'ok    ' : 'FAILED'} ${name}${isRight ? '' : `: ${found}`}`,
  );
  hasFailed ||= !isRight;
}

const settings = await fetch(`${origin}/.netlify/identity/settings`).then(
  (response) => (response.ok ? response.json() : null),
  () => null,
);
check('Identity is on', settings !== null, 'no settings');
check(
  'Registration is "Invite only"',
  settings?.disable_signup === true,
  'open',
);
check('Google is on', settings?.external?.google === true, 'off');

const anonymous = await ask();
check('401 without a sign-in', anonymous.status === 401, anonymous.status);
const forged = await ask({ origin, authorization: 'Bearer a.b.c' });
check('401 with a made-up one', forged.status === 401, forged.status);
const foreign = await ask({ origin: 'https://example.com' });
check('403 from another site', foreign.status === 403, foreign.status);

// Netlify counts with a delay of up to 10 s. One request after the other stays
// on one connection, which matters behind a proxy with several addresses.
const end = Date.now() + LIMIT_TIMEOUT_MS;
let status = 0;
while (status !== 429 && Date.now() < end) ({ status } = await ask());
check(
  `429 beyond ${REQUESTS_PER_MINUTE} requests a minute`,
  status === 429,
  status,
);
process.exit(hasFailed ? 1 : 0);
