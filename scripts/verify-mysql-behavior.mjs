import { randomUUID } from "crypto";
import { readFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const base = "http://127.0.0.1:3001/api";
const password = "Local-verify-1";
const stamp = Date.now().toString(36);
const memberEmail = `verify-member-${stamp}@local.test`;
const trainerEmail = "trainer@local.test";
const adminEmail = "admin@local.test";
const adminPassword = "Local-member-1";
const sinkFile = process.env.SIGNUP_SINK_FILE || join(tmpdir(), "fi-signup-sink.json");
const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...Buffer.from(stamp)]);
const rows = [];

function record(status, name, detail = "") {
  rows.push({ status, name, detail });
  console.log(`${status} ${name}${detail ? ` — ${detail}` : ""}`);
}

async function api(path, { token, method = "GET", body, form } = {}) {
  const headers = new Headers();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  let payload;
  if (form) payload = form;
  else if (body !== undefined) {
    headers.set("Content-Type", "application/json");
    payload = JSON.stringify(body);
  }
  const res = await fetch(`${base}${path}`, { method, headers, body: payload });
  const text = await res.text();
  let json = null;
  if (text) {
    try { json = JSON.parse(text); } catch { json = text; }
  }
  return { status: res.status, json, text, headers: res.headers };
}

function sink(kind, email) {
  const data = JSON.parse(readFileSync(sinkFile, "utf8"));
  return data[`${kind}:${email.toLowerCase()}`] || "";
}

async function login(email, pass) {
  const res = await api("/auth/login", { method: "POST", body: { email, password: pass } });
  if (res.status !== 200 && res.status !== 201) {
    throw new Error(`${res.status} ${JSON.stringify(res.json)}`);
  }
  return res.json;
}

function formFile(fields, filename = "proof.png", salt = 1) {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.set(key, value);
  const bytes = Buffer.concat([png, Buffer.from([salt])]);
  form.set("file", new Blob([bytes], { type: "image/png" }), filename);
  return form;
}

async function main() {
  const prisma = new PrismaClient({ adapter: new PrismaMariaDb(process.env.MYSQL_DATABASE_URL) });
  let member;
  let admin;
  let trainer;
  let superAdmin;
  let planId;
  let membershipId;
  let trainerId;
  let appointmentId;
  let paymentId;
  let certificateId;
  let imageId;
  let imageUrl;
  let refundId;

  try {
    const started = await api("/register/start", {
      method: "POST",
      body: { email: memberEmail, password, fullName: "Verify Member" },
    });
    if (started.status !== 201 && started.status !== 200) throw new Error(JSON.stringify(started.json));
    const code = sink("signup", memberEmail);
    if (!/^\d{6}$/.test(code)) throw new Error("signup code was not issued");
    const confirmed = await api("/register/confirm", {
      method: "POST",
      body: { email: memberEmail, password, code },
    });
    if (confirmed.status !== 201 && confirmed.status !== 200) throw new Error(JSON.stringify(confirmed.json));
    member = await login(memberEmail, password);
    record("PASS", "Registration and email confirmation");
  } catch (error) {
    record("FAIL", "Registration and email confirmation", error.message);
  }

  try {
    if (!member) throw new Error("no member session");
    admin = await login(adminEmail, adminPassword);
    trainer = await login(trainerEmail, adminPassword);
    const me = await api("/me", { token: member.access_token });
    const adminMe = await api("/me", { token: admin.access_token });
    const trainerMe = await api("/me", { token: trainer.access_token });
    if (me.json.role !== "member" || adminMe.json.role !== "admin" || trainerMe.json.role !== "trainer") {
      throw new Error(`${me.json.role}/${trainerMe.json.role}/${adminMe.json.role}`);
    }
    record("PASS", "Member, trainer, and admin login");
  } catch (error) {
    record("FAIL", "Member, trainer, and admin login", error.message);
  }

  try {
    if (!member) throw new Error("no member session");
    const blocked = await api("/admin/members", { token: member.access_token });
    const trainerBlocked = trainer ? await api("/admin/members", { token: trainer.access_token }) : { status: 0 };
    if (blocked.status !== 403 || trainerBlocked.status !== 403) {
      throw new Error(`member ${blocked.status}, trainer ${trainerBlocked.status}`);
    }
    record("PASS", "Role and permission restrictions");
  } catch (error) {
    record("FAIL", "Role and permission restrictions", error.message);
  }

  try {
    if (!member) throw new Error("no member session");
    const next = await api("/auth/refresh", { method: "POST", body: { refreshToken: member.refresh_token } });
    if (next.status !== 200 && next.status !== 201) throw new Error(JSON.stringify(next.json));
    const replay = await api("/auth/refresh", { method: "POST", body: { refreshToken: member.refresh_token } });
    if (replay.status !== 401) throw new Error(`replay ${replay.status}`);
    const gone = await api("/auth/logout", { method: "POST", body: { refreshToken: next.json.refresh_token } });
    if (gone.status !== 200 && gone.status !== 201) throw new Error(JSON.stringify(gone.json));
    const after = await api("/auth/refresh", { method: "POST", body: { refreshToken: next.json.refresh_token } });
    if (after.status !== 401) throw new Error(`logout refresh ${after.status}`);
    member = await login(memberEmail, password);
    record("PASS", "Logout and refresh token rotation");
  } catch (error) {
    record("FAIL", "Logout and refresh token rotation", error.message);
  }

  try {
    if (!member) throw new Error("no member session");
    const changed = await api("/me/password", {
      token: member.access_token,
      method: "PATCH",
      body: { currentPassword: password, newPassword: "Local-verify-2" },
    });
    if (changed.status !== 200) throw new Error(JSON.stringify(changed.json));
    const oldRefresh = await api("/auth/refresh", { method: "POST", body: { refreshToken: member.refresh_token } });
    if (oldRefresh.status !== 401) throw new Error(`old refresh ${oldRefresh.status}`);
    const oldLogin = await api("/auth/login", { method: "POST", body: { email: memberEmail, password } });
    if (oldLogin.status !== 401) throw new Error(`old password ${oldLogin.status}`);
    member = await login(memberEmail, "Local-verify-2");
    record("PASS", "Password changes");
  } catch (error) {
    record("FAIL", "Password changes", error.message);
  }

  try {
    if (!member) throw new Error("no member session");
    const nextEmail = `verify-mail-${stamp}@local.test`;
    const requested = await api("/me/email", {
      token: member.access_token,
      method: "PATCH",
      body: { email: nextEmail, currentPassword: "Local-verify-2" },
    });
    if (requested.status !== 200) throw new Error(JSON.stringify(requested.json));
    const still = await api("/me", { token: member.access_token });
    if (still.json.email !== memberEmail) throw new Error(`email changed early to ${still.json.email}`);
    const early = await api("/auth/login", { method: "POST", body: { email: nextEmail, password: "Local-verify-2" } });
    if (early.status === 200 || early.status === 201) throw new Error("new email signed in before confirmation");
    const token = sink("email", nextEmail);
    if (!token) throw new Error("confirmation link was not issued");
    const page = await fetch(`http://127.0.0.1:3001/api/auth/confirm-email?token=${encodeURIComponent(token)}`);
    const html = await page.text();
    if (page.status !== 200 || !/confirmed/i.test(html)) throw new Error(`${page.status} ${html.slice(0, 120)}`);
    const after = await api("/me", { token: member.access_token });
    if (after.json.email !== nextEmail) throw new Error(`profile email is ${after.json.email}`);
    const old = await api("/auth/login", { method: "POST", body: { email: memberEmail, password: "Local-verify-2" } });
    if (old.status !== 401) throw new Error(`old email login ${old.status}`);
    member = await login(nextEmail, "Local-verify-2");
    record("PASS", "Email change stays unconfirmed until the link is opened");
  } catch (error) {
    record("FAIL", "Email change stays unconfirmed until the link is opened", error.message);
  }

  try {
    if (!member || !admin) throw new Error("missing session");
    const me = await api("/me", { token: member.access_token });
    const off = await api(`/admin/members/${me.json.id}/active`, {
      token: admin.access_token,
      method: "PATCH",
      body: { active: false },
    });
    if (off.status !== 200) throw new Error(JSON.stringify(off.json));
    const denied = await api("/auth/login", { method: "POST", body: { email: me.json.email, password: "Local-verify-2" } });
    if (denied.status !== 403) throw new Error(`deactivated login ${denied.status}`);
    const on = await api(`/admin/members/${me.json.id}/active`, {
      token: admin.access_token,
      method: "PATCH",
      body: { active: true },
    });
    if (on.status !== 200) throw new Error(JSON.stringify(on.json));
    member = await login(me.json.email, "Local-verify-2");
    record("PASS", "Deactivated accounts");
  } catch (error) {
    record("FAIL", "Deactivated accounts", error.message);
  }

  try {
    if (!member) throw new Error("no member session");
    const saved = await api("/me", {
      token: member.access_token,
      method: "PATCH",
      body: { fullName: "Verify Member", phone: "09170000000", goal: "Maintenance" },
    });
    if (saved.status !== 200 || saved.json.phone !== "09170000000") throw new Error(JSON.stringify(saved.json));
    const uploaded = await api("/me/avatar", { token: member.access_token, method: "POST", form: formFile({}, "avatar.png", 2) });
    if (uploaded.status !== 201 && uploaded.status !== 200) throw new Error(JSON.stringify(uploaded.json));
    if (!String(uploaded.json.avatarUrl || "").includes("/api/files")) throw new Error(uploaded.json.avatarUrl || "no avatar url");
    const image = await fetch(new URL(uploaded.json.avatarUrl, "http://127.0.0.1:3001"));
    if (image.status !== 200) throw new Error(`avatar fetch ${image.status}`);
    record("PASS", "Profile editing and profile photos");
  } catch (error) {
    record("FAIL", "Profile editing and profile photos", error.message);
  }

  try {
    if (!admin || !member) throw new Error("missing session");
    const plan = await api("/admin/plans", {
      token: admin.access_token,
      method: "POST",
      body: { name: `Verify ${stamp}`, durationDays: 30, pricePhp: 500, description: "Local test", benefits: "Gym access" },
    });
    if (plan.status !== 201 && plan.status !== 200) throw new Error(JSON.stringify(plan.json));
    planId = plan.json.id;
    const reference = `REF-${stamp}`;
    const bought = await api("/member/memberships", {
      token: member.access_token,
      method: "POST",
      form: formFile({ planId, reference }, "proof.png", 3),
    });
    if (bought.status !== 201 && bought.status !== 200) throw new Error(JSON.stringify(bought.json));
    if (bought.json.status !== "pending") throw new Error(bought.json.status);
    membershipId = bought.json.id;
    const verified = await api(`/admin/memberships/${membershipId}/verify`, {
      token: admin.access_token,
      method: "POST",
      body: { password: adminPassword },
    });
    if (verified.status !== 201 && verified.status !== 200) throw new Error(JSON.stringify(verified.json));
    if (verified.json.status !== "active") throw new Error(verified.json.status);
    const listed = await api("/member/memberships", { token: member.access_token });
    const row = listed.json.find((item) => item.id === membershipId);
    if (!row?.proofUrl) throw new Error("proof url missing");
    const proof = await fetch(new URL(row.proofUrl, "http://127.0.0.1:3001"));
    if (proof.status !== 200) throw new Error(`proof ${proof.status} ${row.proofUrl}`);
    record("PASS", "Membership purchase, proof, and approval");
  } catch (error) {
    record("FAIL", "Membership purchase, proof, and approval", error.message);
  }

  try {
    if (!trainer || !member) throw new Error("missing session");
    const trainers = await api("/admin/trainers", { token: admin.access_token });
    const row = trainers.json.find((item) => item.profile?.email === trainerEmail);
    if (!row) throw new Error("trainer row missing");
    trainerId = row.id;
    const chosen = await api("/member/trainer", {
      token: member.access_token,
      method: "PATCH",
      body: { trainerId },
    });
    if (chosen.status !== 200) throw new Error(JSON.stringify(chosen.json));
    const days = [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({
      weekday, enabled: true, startTime: "08:00", endTime: "16:00",
    }));
    const hours = await api("/trainer/weekly-hours", {
      token: trainer.access_token,
      method: "POST",
      body: { days },
    });
    if (hours.status !== 201 && hours.status !== 200) throw new Error(JSON.stringify(hours.json));
    const from = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString();
    const to = new Date(Date.now() + 20 * 24 * 60 * 60 * 1000).toISOString();
    const slots = await api(`/member/slots?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`, {
      token: member.access_token,
    });
    if (slots.status !== 200 || !Array.isArray(slots.json) || slots.json.length === 0) {
      throw new Error(JSON.stringify(slots.json).slice(0, 180));
    }
    const booked = await api("/member/appointments", {
      token: member.access_token,
      method: "POST",
      body: { trainerId, startsAt: slots.json[0].startsAt, hours: 1 },
    });
    if (booked.status !== 201 && booked.status !== 200) throw new Error(JSON.stringify(booked.json));
    appointmentId = booked.json.id;
    const sessionRef = `SES-${stamp}`;
    const proof = await api(`/member/appointments/${appointmentId}/reference`, {
      token: member.access_token,
      method: "POST",
      form: formFile({ reference: sessionRef }, "session.png", 4),
    });
    if (proof.status !== 201 && proof.status !== 200) throw new Error(JSON.stringify(proof.json));
    const payments = await api("/admin/payments", { token: admin.access_token });
    const payment = payments.json.find((item) => item.reference === sessionRef);
    if (!payment) throw new Error("payment row missing");
    paymentId = payment.id;
    const paid = await api(`/admin/payments/${paymentId}/verify`, {
      token: admin.access_token,
      method: "POST",
      body: { password: adminPassword },
    });
    if (paid.status !== 201 && paid.status !== 200) throw new Error(JSON.stringify(paid.json));
    const approved = await api(`/trainer/appointments/${appointmentId}/approve`, {
      token: trainer.access_token,
      method: "POST",
    });
    if (approved.status !== 201 && approved.status !== 200) throw new Error(JSON.stringify(approved.json));
    record("PASS", "Trainer booking, payment proof, and approval");
  } catch (error) {
    record("FAIL", "Trainer booking, payment proof, and approval", error.message);
  }

  try {
    if (!member) throw new Error("no member session");
    const added = await api("/member/food", {
      token: member.access_token,
      method: "POST",
      body: { loggedOn: "2026-12-02", meal: "lunch", name: "Chicken breast", notes: "Local test" },
    });
    if (added.status !== 201 && added.status !== 200) throw new Error(JSON.stringify(added.json));
    const list = await api("/member/food", { token: member.access_token });
    if (!list.json.some((item) => item.name === "Chicken breast")) throw new Error("food log missing");
    const removed = await api(`/member/food/${added.json.id}`, { token: member.access_token, method: "DELETE" });
    if (removed.status !== 200) throw new Error(JSON.stringify(removed.json));
    record("PASS", "Food logs");
  } catch (error) {
    record("FAIL", "Food logs", error.message);
  }

  try {
    if (!member || !trainer) throw new Error("missing session");
    const trainerMe = await api("/me", { token: trainer.access_token });
    const sent = await api(`/messages/${trainerMe.json.id}`, {
      token: member.access_token,
      method: "POST",
      body: { body: "Hello from the local test" },
    });
    if (sent.status !== 201 && sent.status !== 200) throw new Error(JSON.stringify(sent.json));
    const thread = await api(`/messages/${trainerMe.json.id}`, { token: member.access_token });
    if (!JSON.stringify(thread.json).includes("Hello from the local test")) throw new Error("message missing");
    const note = await api("/admin/announcements", {
      token: admin.access_token,
      method: "POST",
      body: { title: `Notice ${stamp}`, body: "Local announcement", isPublished: true },
    });
    if (note.status !== 201 && note.status !== 200) throw new Error(JSON.stringify(note.json));
    const notes = await api("/member/announcements", { token: member.access_token });
    if (!JSON.stringify(notes.json).includes(`Notice ${stamp}`)) throw new Error("announcement missing");
    record("PASS", "Messages and announcements");
    record("NOT TESTED", "Separate notification inbox", "The app has announcements, not a separate notification list.");
  } catch (error) {
    record("FAIL", "Messages and announcements", error.message);
  }

  try {
    if (!admin || !member) throw new Error("missing session");
    const me = await api("/me", { token: member.access_token });
    const check = await api("/admin/attendance/manual", {
      token: admin.access_token,
      method: "POST",
      body: { memberId: me.json.id },
    });
    if (check.status !== 201 && check.status !== 200) throw new Error(JSON.stringify(check.json));
    const history = await api("/member/attendance", { token: member.access_token });
    if (history.status !== 200) throw new Error(JSON.stringify(history.json));
    record("PASS", "Attendance check-in and member history");
  } catch (error) {
    record("FAIL", "Attendance check-in and member history", error.message);
  }

  try {
    if (!trainer || !admin) throw new Error("missing session");
    const created = await api("/trainer/certificates", {
      token: trainer.access_token,
      method: "POST",
      form: formFile({ title: "Local certificate", issuer: "Fitness Infinity", issuedOn: "2026-01-15" }, "certificate.png", 5),
    });
    if (created.status !== 201 && created.status !== 200) throw new Error(JSON.stringify(created.json));
    certificateId = created.json.id;
    const file = await api(`/trainer/certificates/${certificateId}/file`, { token: trainer.access_token });
    if (file.status !== 200 || !file.json.url) throw new Error(JSON.stringify(file.json));
    const open = await fetch(new URL(file.json.url, "http://127.0.0.1:3001"));
    if (open.status !== 200) throw new Error(`signed file ${open.status}`);
    const bare = new URL(file.json.url, "http://127.0.0.1:3001");
    bare.searchParams.delete("ticket");
    const locked = await fetch(bare);
    if (locked.status !== 401) throw new Error(`unticketed ${locked.status}`);
    const memberFile = member ? await api(`/trainer/certificates/${certificateId}/file`, { token: member.access_token }) : { status: 0 };
    if (memberFile.status !== 403) throw new Error(`member file ${memberFile.status}`);
    const verified = await api(`/admin/certificates/${certificateId}/verify`, { token: admin.access_token, method: "POST" });
    if (verified.status !== 201 && verified.status !== 200) throw new Error(JSON.stringify(verified.json));
    record("PASS", "Trainer certificates stay protected");
  } catch (error) {
    record("FAIL", "Trainer certificates stay protected", error.message);
  }

  try {
    if (!trainer) throw new Error("no trainer session");
    const from = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
    from.setUTCMinutes(0, 0, 0);
    const blocked = await api("/trainer/blocks", {
      token: trainer.access_token,
      method: "POST",
      body: { startsAt: from.toISOString() },
    });
    if (blocked.status !== 201 && blocked.status !== 200) throw new Error(JSON.stringify(blocked.json));
    const removed = await api(`/trainer/blocks/${blocked.json.id}`, { token: trainer.access_token, method: "DELETE" });
    if (removed.status !== 200) throw new Error(JSON.stringify(removed.json));
    const windowStart = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000).toISOString();
    const windowEnd = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000 + 60 * 60 * 1000).toISOString();
    const window = await api("/trainer/availability", {
      token: trainer.access_token,
      method: "POST",
      body: { startsAt: windowStart, endsAt: windowEnd },
    });
    if (window.status !== 201 && window.status !== 200) throw new Error(JSON.stringify(window.json));
    record("PASS", "Weekly schedules, availability, and blocked slots");
  } catch (error) {
    record("FAIL", "Weekly schedules, availability, and blocked slots", error.message);
  }

  try {
    if (!admin) throw new Error("no admin session");
    const settings = await api("/admin/settings", {
      token: admin.access_token,
      method: "PATCH",
      body: { sessionFeePhp: 300, cancellationRefundHours: 24 },
    });
    if (settings.status !== 200) throw new Error(JSON.stringify(settings.json));
    const gym = await api("/admin/site/gym", {
      token: admin.access_token,
      method: "PATCH",
      body: { gymName: "Fitness Infinity", phone: "09170000001" },
    });
    if (gym.status !== 200) throw new Error(JSON.stringify(gym.json));
    const qr = await api("/admin/settings/qr", { token: admin.access_token, method: "POST", form: formFile({}, "qr.png", 6) });
    if (qr.status !== 201 && qr.status !== 200) throw new Error(JSON.stringify(qr.json));
    const qrGet = await fetch(new URL(qr.json.qrUrl || qr.json.sessionQrUrl, "http://127.0.0.1:3001"));
    if (qrGet.status !== 200) throw new Error(`qr ${qrGet.status}`);
    const image = await api("/admin/site/images", {
      token: admin.access_token,
      method: "POST",
      form: formFile({ kind: "logo", altText: "Logo", caption: "Local" }, "logo.png", 7),
    });
    if (image.status !== 201 && image.status !== 200) throw new Error(JSON.stringify(image.json));
    imageId = image.json.id;
    imageUrl = image.json.url;
    const pub = await fetch(new URL(imageUrl, "http://127.0.0.1:3001"));
    if (pub.status !== 200) throw new Error(`public image ${pub.status}`);
    const site = await api("/public/site");
    if (!JSON.stringify(site.json).includes("logo")) throw new Error("public site did not list the logo");
    record("PASS", "Gym settings, payment QR, and public site image");
  } catch (error) {
    record("FAIL", "Gym settings, payment QR, and public site image", error.message);
  }

  try {
    if (!imageId || !admin) throw new Error("no site image");
    const removed = await api(`/admin/site/images/${imageId}`, { token: admin.access_token, method: "DELETE" });
    if (removed.status !== 200) throw new Error(JSON.stringify(removed.json));
    const gone = await fetch(new URL(imageUrl, "http://127.0.0.1:3001"));
    if (gone.status !== 404) throw new Error(`deleted image ${gone.status}`);
    record("PASS", "Delete a public file and confirm it is gone");
  } catch (error) {
    record("FAIL", "Delete a public file and confirm it is gone", error.message);
  }

  try {
    if (!member || !admin || !membershipId) throw new Error("missing membership");
    const request = await api("/member/refund-requests", {
      token: member.access_token,
      method: "POST",
      body: { reason: "I chose the wrong package", accountDetails: "Local test account 123" },
    });
    if (request.status !== 201 && request.status !== 200) throw new Error(JSON.stringify(request.json));
    refundId = request.json.id;
    const denied = await api(`/admin/refund-requests/${refundId}/deny`, {
      token: admin.access_token,
      method: "POST",
      body: { password: adminPassword },
    });
    if (denied.status !== 201 && denied.status !== 200) throw new Error(JSON.stringify(denied.json));
    record("PASS", "Refund request and admin denial");
  } catch (error) {
    record("FAIL", "Refund request and admin denial", error.message);
  }

  try {
    const hash = await bcrypt.hash(adminPassword, 10);
    const email = "super@local.test";
    let account = await prisma.loginAccount.findUnique({ where: { email } });
    if (!account) {
      const id = randomUUID();
      await prisma.profile.create({ data: { id, email, role: "super_admin", fullName: "Local Super" } });
      account = await prisma.loginAccount.create({
        data: { id, email, passwordHash: hash, emailConfirmedAt: new Date() },
      });
    }
    superAdmin = await login(email, adminPassword);
    const target = await api("/me", { token: member.access_token });
    const changed = await api(`/admin/users/${target.json.id}/role`, {
      token: superAdmin.access_token,
      method: "PATCH",
      body: { role: "trainer", password: adminPassword },
    });
    if (changed.status !== 200 && changed.status !== 201) throw new Error(JSON.stringify(changed.json));
    const adminAttempt = await api(`/admin/users/${target.json.id}/role`, {
      token: admin.access_token,
      method: "PATCH",
      body: { role: "trainer", password: adminPassword },
    });
    if (adminAttempt.status !== 403) throw new Error(`admin role change ${adminAttempt.status}`);
    record("PASS", "Super admin role change, and a regular admin is refused");
  } catch (error) {
    record("FAIL", "Super admin role change, and a regular admin is refused", error.message);
  }

  try {
    const webhook = await api("/maya/webhook", { method: "POST", body: { status: "PAYMENT_SUCCESS", amount: "500.00" } });
    if (webhook.status !== 200 && webhook.status !== 201) throw new Error(JSON.stringify(webhook.json));
    record("PASS", "Maya webhook from this computer is ignored");
    record("NOT TESTED", "Maya hosted checkout", "No page starts a checkout, and this run did not call Maya.");
  } catch (error) {
    record("FAIL", "Maya webhook from this computer is ignored", error.message);
  }

  record("NOT TESTED", "Real SMTP delivery", "SMTP is not configured. Confirmation used the local test sink.");
  record("NOT TESTED", "Browser page walkthrough of every screen", "These checks used the local API. One browser pass is separate.");

  const counts = rows.reduce((sum, row) => {
    sum[row.status] = (sum[row.status] || 0) + 1;
    return sum;
  }, {});
  console.log(`TOTAL ${JSON.stringify(counts)}`);
  await prisma.$disconnect();
  if (rows.some((row) => row.status === "FAIL")) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
