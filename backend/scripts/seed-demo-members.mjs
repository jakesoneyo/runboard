// 데모 조직(Runboard QA)에 멤버 3명을 추가하고 실행에 배정하는 1회성 스크립트(공개 REST API만 사용).
// DB에 직접 쓰지 않으므로 로컬·운영 어디든 같은 방식으로 돌고, 감사로그(MEMBER_JOINED 등)도 정상 경로로 쌓인다.
// 실행: API_URL=https://runboard-backend.onrender.com/api node scripts/seed-demo-members.mjs
// idempotent — 멤버가 이미 2명 이상이면 스킵한다. 비밀번호 검증은 우회하지 않고 admin/admin으로 정상 로그인한다.
const API = process.env.API_URL ?? 'http://localhost:3000/api';
const PASSWORD = 'demo-member-pw1';
const MEMBERS = [
  {
    email: 'minji.kim@runboard-demo.example.com',
    name: '김민지',
    role: 'QA_LEAD',
  },
  {
    email: 'seojun.park@runboard-demo.example.com',
    name: '박서준',
    role: 'TESTER',
  },
  {
    email: 'hayun.lee@runboard-demo.example.com',
    name: '이하윤',
    role: 'TESTER',
  },
];

async function call(method, path, body, token) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    body: body && JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${text}`);
  return text ? JSON.parse(text) : null;
}

const admin = await call('POST', '/auth/login', {
  email: 'admin',
  password: 'admin',
});
const org = admin.memberships.find((m) => m.name === 'Runboard QA');
const base = `/orgs/${org.organizationId}`;
const members = await call('GET', `${base}/members`, null, admin.accessToken);
if (members.length >= 2) {
  console.log('[seed-members] 이미 멤버가 있습니다 — 스킵합니다.');
  process.exit(0);
}

const ids = {};
for (const m of MEMBERS) {
  const { user, accessToken } = await call('POST', '/auth/register', {
    email: m.email,
    password: PASSWORD,
    name: m.name,
  });
  const invite = await call(
    'POST',
    `${base}/invitations`,
    { email: m.email, role: m.role },
    admin.accessToken,
  );
  const token = new URL(invite.inviteUrl, 'http://localhost').searchParams.get(
    'token',
  );
  await call('POST', '/invitations/accept', { token }, accessToken);
  ids[m.name] = user.id;
}

const { items: runs } = await call(
  'GET',
  `${base}/runs?take=20`,
  null,
  admin.accessToken,
);
const plan = {
  '인증 스모크 테스트 v1': ['김민지', '박서준'],
  '결제 회귀 테스트 v1': ['이하윤'],
  '인증 스프린트 24 실행': ['박서준', '이하윤'],
};
for (const run of runs) {
  const names = plan[run.name];
  if (!names) continue;
  const userIds = names.map((n) => ids[n]);
  if (run.name === '인증 스프린트 24 실행') userIds.push(admin.user.id);
  await call(
    'PUT',
    `${base}/runs/${run.id}/assignees`,
    { userIds },
    admin.accessToken,
  );
}
console.log('[seed-members] 완료: 멤버 3명 추가, 실행 배정');
