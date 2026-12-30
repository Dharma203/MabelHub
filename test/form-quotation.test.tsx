import { fireEvent, render, screen } from "@testing-library/react";

import { EProcurementRequestForm } from "@/components/e-procurement/request-form";
import { incompleteProductMessage } from "@/lib/eproc-product-fields";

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

it("validasi tampil sebagai toast bawah, bukan alert browser", () => {
  const alertSpy = jest.spyOn(window, "alert").mockImplementation(() => {});
  render(<EProcurementRequestForm embedded />);
  fireEvent.click(screen.getByRole("button", { name: /kirim|ajukan/i }));
  expect(screen.getByRole("alert").textContent).toContain("Pilih KLPD dari daftar.");
  expect(alertSpy).not.toHaveBeenCalled();
});

it("kolom yang belum diisi diberi pesan merah setelah kirim, lalu hilang saat diisi", () => {
  render(<EProcurementRequestForm embedded />);
  expect(screen.queryByText("Spesifikasi wajib diisi.")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: /kirim|ajukan/i }));
  expect(screen.getByText("Deadline usulan wajib diisi.")).toBeTruthy();
  const spec = document.querySelector("textarea[aria-invalid='true']") as HTMLTextAreaElement;
  fireEvent.change(spec, { target: { value: "RAM 8 GB" } });
  expect(screen.queryByText("Spesifikasi wajib diisi.")).toBeNull();
  expect(spec.getAttribute("aria-invalid")).toBe("false");
});

it("pesan produk hanya menyebut kolom yang belum diisi", () => {
  const errors = { a: {}, b: { merek: "x", paguPerItem: "x" } };
  expect(incompleteProductMessage([{ id: "a" }, { id: "b" }], errors)).toBe("Data produk ke-2 belum lengkap: Merek, Pagu.");
  expect(incompleteProductMessage([{ id: "a" }], errors)).toBeNull();
});
