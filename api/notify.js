// بدون أي مفتاح سري: Vercel بيثبت هويته لجوجل بتوكن مؤقت (OIDC)
const admin = require("firebase-admin");
const { Firestore } = require("@google-cloud/firestore");
const { ExternalAccountClient } = require("google-auth-library");
const { getVercelOidcToken } = require("@vercel/oidc");

let db;
function init() {
  if (db) return;
  const env = k => { const v = (process.env[k] || "").trim(); if (!v) throw new Error("missing " + k); return v; };
  const projectId = env("GCP_PROJECT_ID");
  const authClient = ExternalAccountClient.fromJSON({
    type: "external_account",
    audience: `//iam.googleapis.com/projects/${env("GCP_PROJECT_NUMBER")}/locations/global/workloadIdentityPools/${env("GCP_WORKLOAD_IDENTITY_POOL_ID")}/providers/${env("GCP_WORKLOAD_IDENTITY_POOL_PROVIDER_ID")}`,
    subject_token_type: "urn:ietf:params:oauth:token-type:jwt",
    token_url: "https://sts.googleapis.com/v1/token",
    service_account_impersonation_url: `https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${env("GCP_SERVICE_ACCOUNT_EMAIL")}:generateAccessToken`,
    subject_token_supplier: { getSubjectToken: () => getVercelOidcToken() }
  });
  authClient.scopes = ["https://www.googleapis.com/auth/cloud-platform"];
  if (!admin.apps.length) admin.initializeApp({
    projectId,
    credential: { getAccessToken: async () => ({ access_token: (await authClient.getAccessToken()).token, expires_in: 300 }) }
  });
  db = new Firestore({ projectId, authClient });
}

// صورة صاحب الرسالة (بمعرف الرسالة العشوائي)
async function avatar(res, id) {
  try {
    init();
    const d = (await db.doc("chat/" + id).get()).data();
    const img = d && (await db.doc("avatars/" + d.uid).get()).data()?.img;
    if (!img) return res.status(404).end();
    if (img.startsWith("https://")) return res.redirect(302, img);
    res.setHeader("Content-Type", "image/jpeg");
    res.setHeader("Cache-Control", "private, max-age=300");
    res.status(200).send(Buffer.from(img.split(",")[1], "base64"));
  } catch (e) {
    console.error(e);
    res.status(500).end();
  }
}

module.exports = async (req, res) => {
  const m = String(req.query?.m || "");
  if (req.method === "GET" && /^[A-Za-z0-9]{10,40}$/.test(m)) return avatar(res, m);
  if (req.method !== "POST") return res.status(405).end();
  try {
    init();
    const jwt = String(req.headers.authorization || "").replace(/^Bearer /, "");
    let user;
    try { user = await admin.auth().verifyIdToken(jwt); } catch { return res.status(401).end(); }
    if (!user.email_verified) return res.status(403).end();
    const id = String(req.body?.id || "");
    if (!/^[A-Za-z0-9]{10,40}$/.test(id)) return res.status(400).end();

    // الرسالة لازم تكون بتاعته وجديدة، وتتبعت مرة واحدة، ومرة كل 15 ثانية لكل شخص
    const msgRef = db.doc("chat/" + id), rateRef = db.doc("push_rate/" + user.uid);
    const msg = await db.runTransaction(async t => {
      const [m, r] = await Promise.all([t.get(msgRef), t.get(rateRef)]);
      const d = m.data(), now = Date.now();
      if (!d || d.uid !== user.uid || d.notified || !d.at || now - d.at.toMillis() > 120000) return null;
      if (r.exists && now - r.data().at < 15000) return null;
      t.update(msgRef, { notified: true });
      t.set(rateRef, { at: now });
      return d;
    });
    if (!msg) return res.status(204).end();

    const docs = (await db.collection("fcm").get()).docs.filter(d => d.data().uid !== user.uid);
    for (let i = 0; i < docs.length; i += 500) {
      const part = docs.slice(i, i + 500);
      const out = await admin.messaging().sendEachForMulticast({
        tokens: part.map(d => d.id),
        data: { title: String(msg.n), body: String(msg.t).slice(0, 120), icon: "/api/notify?m=" + id },
        webpush: { headers: { Urgency: "high", TTL: "86400" } }
      });
      await Promise.all(out.responses.map((r, k) =>
        r.error?.code === "messaging/registration-token-not-registered" ? part[k].ref.delete() : null));
    }
    res.status(200).end();
  } catch (e) {
    console.error(e);
    res.status(500).end();
  }
};
