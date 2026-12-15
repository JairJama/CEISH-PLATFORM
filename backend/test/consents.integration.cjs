// Ejecutar tras compilar, con TEST_DATABASE_URL apuntando a una base local
// vacía que solo tenga database/schema.sql. Usa el MinIO de desarrollo.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { NestFactory } = require("@nestjs/core");
const { ValidationPipe } = require("@nestjs/common");
const cookieParser = require("cookie-parser");

test("Anexo 3: cola, reparto concurrente, permisos, corrección y aprobación", async (t) => {
  const url = new URL(process.env.TEST_DATABASE_URL);
  assert.ok(
    ["localhost", "127.0.0.1"].includes(url.hostname) &&
      /^\/ceish_consent_test_\w+$/.test(url.pathname),
  );
  process.env.DATABASE_URL = url.href;
  const { AppModule } = require("../dist/app.module");
  const { PrismaService } = require("../dist/common/prisma/prisma.service");
  const { MinioService } = require("../dist/common/minio/minio.service");
  const app = await NestFactory.create(AppModule, { logger: ["error"] });
  app.use(cookieParser());
  app.useGlobalPipes(new ValidationPipe({ transform: true }));
  await app.listen(0, "127.0.0.1");
  const origin = await app.getUrl();
  const db = app.get(PrismaService);
  const storage = app.get(MinioService);
  const uploaded = new Set();
  for (const method of ["uploadDocument", "uploadProfilePhoto"]) {
    const upload = storage[method].bind(storage);
    storage[method] = async (...args) => {
      const key = await upload(...args);
      uploaded.add(key);
      return key;
    };
  }
  t.after(async () => {
    await Promise.all([...uploaded].map((key) => storage.removeObject(key)));
    await app.close();
    await db.$disconnect();
  });
  assert.equal(
    await db.user.count(),
    0,
    "Se requiere una base de pruebas vacía",
  );
  const password = randomUUID();
  const email = (name) => name + "@example.org";
  const request = async (
    cookie,
    path,
    body,
    method = body ? "POST" : "GET",
  ) => {
    const form = body instanceof FormData;
    return fetch(origin + path, {
      method,
      headers: {
        cookie,
        ...(form ? {} : { "Content-Type": "application/json" }),
      },
      body: form ? body : JSON.stringify(body),
    });
  };
  const json = async (promise, status = 201) => {
    const response = await promise;
    const data = await response.json();
    assert.equal(response.status, status, JSON.stringify(data));
    return data;
  };
  const login = async (name) => {
    const response = await request("", "/auth/login", {
      email: email(name),
      password,
    });
    assert.equal(response.status, 200);
    return response.headers.get("set-cookie").split(";")[0];
  };
  for (const name of ["admin", "teacher", "student", "other"]) {
    const role = name === "other" ? "student" : name;
    await db.user.create({
      data: {
        name,
        email: email(name),
        password,
        role: {
          connectOrCreate: { where: { name: role }, create: { name: role } },
        },
      },
    });
  }
  const admin = await login("admin"),
    student = await login("student"),
    other = await login("other");
  const pdf = (name) =>
    new Blob(["%PDF-1.4\n" + name + "\n%%EOF"], { type: "application/pdf" });
  const protocol = new FormData();
  protocol.append("file", pdf("protocol"), "protocol.pdf");
  const doc = await json(request(student, "/upload", protocol));
  const payload = {
    researchType: "general",
    title: "Proyecto de prueba",
    documents: [{ ...doc, sizeBytes: doc.size }],
    questionnaire: {
      q66: ["CONSENTIMIENTO INFORMADO SUSCRITO POR EL PARTICIPANTE"],
    },
  };
  const form = (initial = false) => {
    const data = new FormData();
    if (initial) data.append("payload", JSON.stringify(payload));
    data.append("annex3", pdf("consent"), "consentimiento.pdf");
    return data;
  };
  const teacher = await login("teacher");
  const readCV = (actor) => json(request(actor, "/curriculum"), 200);
  const saveCV = (actor, data) => request(actor, "/curriculum", data, "PUT");
  const studying = {
    level: "Grado", studyStatus: "studying", degree: "Medicina",
    institution: "Universidad", city: "Quito", country: "Ecuador",
  };
  const fields = {
    cedula: "1234567890", phone: "+593 999999999", city: "Quito",
    address: "Centro", affiliation: "Universidad", education: [studying], draft: false,
  };
  await t.test("Hoja de vida, permisos, borrador y bloqueo de solicitudes", async () => {
    const initial = await readCV(student);
    assert.equal(initial.status, "empty");
    await json(request(student, "/submissions", form(true)), 403);
    await json(request(admin, "/curriculum"), 403);
    await json(saveCV(admin, fields), 403);
    await json(saveCV(student, { ...fields, revision: initial.revision,
      education: [{ ...studying, studyStatus: "graduated" }] }), 400);
    await json(saveCV(student, { ...fields, revision: initial.revision, status: "complete" }), 400);
    const draft = await json(saveCV(student, {
      revision: initial.revision, draft: true, education: [],
    }), 200);
    assert.equal(draft.status, "draft");
    await json(request(student, "/submissions", form(true)), 403);
  });
  await t.test("Cuentas vinculadas, estudios en curso, foto privada y ediciones simultáneas", async () => {
    const accounts = await json(request(admin, "/admin/users"), 200);
    const id = (name) => accounts.find((a) => a.email === email(name)).id;
    const link = "/admin/users/" + id("teacher") + "/identity-link";
    const adminPath = "/admin/users/" + id("student") + "/curriculum";
    await json(saveCV(teacher, { revision: (await readCV(teacher)).revision,
      city: "Loja", draft: true, education: [] }), 200);
    const before = await readCV(student);
    await json(request(admin, link, { researcherId: id("student") }));
    const shared = await readCV(teacher);
    assert.ok(shared.shared);
    assert.deepEqual(shared, await readCV(student));
    await json(saveCV(student, { ...fields, revision: before.revision }), 409);
    const data = new FormData();
    data.set("profile", JSON.stringify({ ...fields, revision: shared.revision }));
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=", "base64");
    data.set("photo", new Blob([png], {type:"image/png"}), "photo.png");
    const saved = await json(saveCV(teacher, data), 200);
    assert.equal(saved.status, "complete");
    assert.equal(saved.education[0].graduationYear, null);
    assert.deepEqual(saved, await readCV(student));
    assert.deepEqual(saved, await json(request(admin, adminPath), 200));
    await json(request(other, adminPath), 403);
    await json(request(other, "/curriculum/photo"), 404);
    assert.deepEqual(Buffer.from(await (await request(admin, adminPath + "/photo")).arrayBuffer()), png);
    const users = await json(request(admin, "/admin/users"), 200);
    for (const name of ["teacher", "student"]) {
      const user = users.find((a) => a.id === id(name));
      assert.equal(user.curriculum_status, "complete");
      assert.equal(user.linked_account.curriculum, undefined);
    }
    const updates = await Promise.all([teacher, student].map(actor =>
      saveCV(actor, { ...fields, removePhoto: true, revision: saved.revision })));
    assert.deepEqual(updates.map(r => r.status).sort(), [200, 409]);
    await json(request(student, "/curriculum/photo"), 404);
    await json(request(admin, link, undefined, "DELETE"), 200);
    assert.equal((await readCV(teacher)).city, "Loja");
    assert.equal((await readCV(student)).status, "complete");
  });
  const create = () => json(request(student, "/submissions", form(true)));
  await json(request(student, "/submissions", payload), 400);
  await json(
    request(student, "/submissions", {
      ...payload,
      questionnaire: { q66: ["ASENTIMIENTO INFORMADO"] },
    }),
    400,
  );
  const plain = await json(
    request(student, "/submissions", {
      ...payload,
      questionnaire: { q66: ["Otras"], q66_other: "No aplica" },
    }),
  );
  assert.equal(plain.classification_status, "awaiting-first");
  const exempt = await json(
    request(student, "/submissions", {
      ...payload,
      questionnaire: { q66: ["NO APLICA"] },
    }),
  );
  assert.equal(exempt.classification_status, "awaiting-first");
  await json(
    request(student, "/submissions", {
      ...payload,
      questionnaire: { q66: ["NO APLICA", "CONSENTIMIENTO INFORMADO"] },
    }),
    400,
  );
  const first = await create();
  assert.equal(first.classification_status, "awaiting-consent");
  const lookup = (id) =>
    db.submission.findUniqueOrThrow({
      where: { id },
      include: { stratification: true, consentVersions: true },
    });
  assert.equal((await lookup(first.id)).representativeId, null);
  const reps = [];
  for (const name of ["Primero", "Segundo", "Tercero"]) {
    const account = await json(
      request(admin, "/admin/users/committee-members", {
        role: "representative",
        name,
        email: email(name),
        password,
        affiliation: "Comunidad",
        membershipType: "permanent",
      }),
    );
    assert.equal(account.role, "representative");
    reps.push({ id: account.id, cookie: await login(name) });
  }
  const rep = reps[0].cookie,
    wrong = reps[1].cookie;
  await json(request(rep, "/curriculum"), 403);
  await json(saveCV(rep, fields), 403);
  const list = (cookie) => json(request(cookie, "/consents"), 200);
  const loads = async () =>
    (await Promise.all(reps.map((r) => list(r.cookie))))
      .map((rows) => rows.length)
      .sort();
  const [a, b] = await Promise.all([create(), create()]);
  assert.deepEqual(await loads(), [1, 1, 1]);
  assert.equal((await lookup(first.id)).stratification, null);
  assert.equal((await lookup(b.id)).stratification, null);
  assert.equal((await list(rep))[0].researchCode, first.research_code);
  const path = "/consents/" + first.consent.id;
  const decide = (cookie, decision = "approved", observations) =>
    request(cookie, path + "/decision", { decision, observations });
  assert.equal((await request(rep, path + "/document")).status, 200);
  assert.equal((await request(wrong, path + "/document")).status, 403);
  assert.equal((await request(rep, "/submissions")).status, 403);
  assert.equal(
    (await request(rep, "/documents/" + first.id + "/raw")).status,
    403,
  );
  assert.equal((await request(rep, "/stratifications")).status, 403);
  assert.equal((await decide(wrong)).status, 403);
  assert.equal((await decide(student)).status, 403);
  assert.equal((await decide(rep, "corrections-required", "  ")).status, 400);
  await json(decide(rep, "corrections-required", "Corrige la fecha"));
  assert.equal(
    (
      await request(
        admin,
        "/admin/users/" + reps[0].id + "/status",
        { active: false },
        "PATCH",
      )
    ).status,
    409,
  );
  await Promise.all([create(), create(), create(), create()]);
  assert.deepEqual(await loads(), [2, 2, 3]);
  const summary = await json(
    request(admin, "/admin/committee-distribution"),
    200,
  );
  assert.equal(summary.consents, 7);
  assert.deepEqual(
    summary.representatives.map((r) => r.consentTasks.length).sort(),
    [2, 2, 3],
  );
  assert.equal(summary.members.length, 1);
  const detail = await json(request(admin, "/admin/research/" + first.id), 200);
  assert.equal(detail.stage, "consent");
  assert.equal(detail.representative_name, "Primero");
  assert.equal(detail.consent_versions[0].observations, "Corrige la fecha");
  const correct = (actor) => request(actor, path + "/corrections", form());
  assert.equal((await correct(other)).status, 403);
  await json(saveCV(student, { ...fields, draft: true, revision: (await readCV(student)).revision }), 200);
  await json(request(student, "/submissions", form(true)), 403);
  const corrections = await Promise.all([correct(student), correct(student)]);
  await json(saveCV(student, { ...fields, revision: (await readCV(student)).revision }), 200);
  assert.deepEqual(corrections.map((r) => r.status).sort(), [201, 409]);
  const next = await corrections.find((r) => r.status === 201).json();
  assert.equal(next.version, 2);
  assert.equal((await decide(rep)).status, 409);
  assert.equal((await lookup(first.id)).representativeId, reps[0].id);
  const approve = () =>
    request(rep, "/consents/" + next.id + "/decision", {
      decision: "approved",
    });
  const results = await Promise.all([approve(), approve()]);
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
  const approved = await lookup(first.id);
  assert.equal(approved.classificationStatus, "awaiting-first");
  assert.ok(approved.stratification);
  assert.equal(approved.consentVersions.length, 2);
  assert.deepEqual(approved.questionnaire, payload.questionnaire);
  assert.equal(approved.documentPath, doc.documentPath);
  assert.equal(
    await db.submissionDocument.count({ where: { submissionId: first.id } }),
    2,
  );
  assert.equal((await approve()).status, 409);
  assert.equal((await request(rep, path + "/document")).status, 403);
  const owner = (await lookup(a.id)).representativeId;
  await json(
    request(admin, "/admin/research/" + a.id + "/cancel", {}, "PATCH"),
    200,
  );
  assert.equal(
    (
      await request(
        reps.find((r) => r.id === owner).cookie,
        "/consents/" + a.consent.id + "/decision",
        { decision: "approved" },
      )
    ).status,
    409,
  );
  assert.equal((await lookup(a.id)).stratification, null);
  const before = await loads();
  const newCase = await create();
  const rows = await Promise.all(reps.map((r) => list(r.cookie)));
  const chosen = rows.find((tasks) =>
    tasks.some((task) => task.researchCode === newCase.research_code),
  );
  assert.equal(chosen.length, before[0] + 1);
});
