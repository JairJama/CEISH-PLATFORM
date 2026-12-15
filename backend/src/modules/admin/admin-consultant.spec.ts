import { AdminService } from "./admin.service";
import type { PrismaService } from "../../common/prisma/prisma.service";

describe("asignación de consultor", () => {
  const classified = {
    classificationStatus: "classified",
    questionnaire: {},
    stratification: { stratifierId: "stratifier", decidedAt: new Date() },
    qualificationCase: null,
  };
  const tx = {
    $queryRaw: jest.fn(),
    submission: { findUnique: jest.fn() },
    user: { findFirst: jest.fn() },
    qualificationCase: { create: jest.fn(), update: jest.fn() },
    qualificationCycle: { create: jest.fn() },
  };
  const service = new AdminService({
    $transaction: (work: (t: typeof tx) => unknown) => work(tx),
  } as unknown as PrismaService);
  beforeEach(() => {
    jest.resetAllMocks();
    tx.submission.findUnique.mockResolvedValue(classified);
    tx.user.findFirst.mockResolvedValue({ name: "Consultor" });
    tx.qualificationCase.create.mockResolvedValue({ id: "case" });
  });
  it("crea el caso y el primer ciclo", async () => {
    await expect(
      service.reassignQualifier("submission", "external"),
    ).resolves.toEqual({ message: "Consultor asignado" });
    expect(tx.qualificationCycle.create).toHaveBeenCalledWith({
      data: { qualificationId: "case", cycleNumber: 1 },
    });
  });
  it("rechaza al estratificador", async () => {
    await expect(
      service.reassignQualifier("submission", "stratifier"),
    ).rejects.toThrow("distinto");
  });
  it("rechaza a una cuenta sin perfil externo activo", async () => {
    tx.user.findFirst.mockResolvedValue(null);
    await expect(
      service.reassignQualifier("submission", "external"),
    ).rejects.toThrow("externo activo");
  });
  it("rechaza casos cerrados", async () => {
    tx.submission.findUnique.mockResolvedValue({
      ...classified,
      qualificationCase: { status: "approved" },
    });
    await expect(
      service.reassignQualifier("submission", "external"),
    ).rejects.toThrow("cerrada");
  });
  it("rechaza asignación repetida", async () => {
    tx.submission.findUnique.mockResolvedValue({
      ...classified,
      qualificationCase: { status: "pending-review", qualifierId: "external" },
    });
    await expect(
      service.reassignQualifier("submission", "external"),
    ).rejects.toThrow("ya está asignado");
  });
});
