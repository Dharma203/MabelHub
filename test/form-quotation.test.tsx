import { render, screen } from "@testing-library/react";

import { EProcurementRequestForm } from "@/components/e-procurement/request-form";

jest.mock("@/components/session/SessionProvider", () => {
  const session = { user: { userId: "u1", role: "SALES", fullName: "Sales A" }, loading: false };
  return { useSession: () => session };
});

beforeEach(() => {
  global.fetch = jest.fn(async () => ({ ok: true, json: async () => ({}) })) as unknown as typeof fetch;
});

const order = (texts: string[]) => {
  const page = document.body.textContent ?? "";
  return texts.map((t) => page.indexOf(t));
};

it("Form Quotation: tanpa Status Ring dan urutan field produk baru (foto paling bawah)", () => {
  render(<EProcurementRequestForm embedded />);
  expect(screen.getByText("Form Quotation")).toBeTruthy();
  expect(screen.queryByText("STATUS RING")).toBeNull();
  const positions = order(["KATEGORI", "SUB-KATEGORI", "MERK", "QTY", "PAGU PER ITEM", "SPESIFIKASI DETAIL", "FOTO (OPSIONAL)"]);
  expect(positions).toEqual([...positions].sort((a, b) => a - b));
  expect(positions).not.toContain(-1);
});

it("form portal lama tidak berubah", () => {
  render(<EProcurementRequestForm />);
  expect(screen.getByText("STATUS RING")).toBeTruthy();
  expect(screen.getByText("MEREK PRODUK")).toBeTruthy();
});
