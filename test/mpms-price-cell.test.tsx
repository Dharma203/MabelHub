import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import { PriceCell } from "@/app/mpms/price-cell";

const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe("PriceCell", () => {
  it("isian pertama tersimpan tanpa alasan", async () => {
    const onSave = jest.fn().mockResolvedValue(true);
    render(<PriceCell label="Deal Price" value={null} disabled={false} onSave={onSave} />);
    fireEvent.click(screen.getByRole("button", { name: "Isi Deal Price" }));
    type("Deal Price", "800000");
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith(800000, ""));
  });

  it("mengubah nilai yang sudah ada mewajibkan alasan", async () => {
    const onSave = jest.fn().mockResolvedValue(true);
    render(<PriceCell label="Deal Price" value={800000} disabled={false} onSave={onSave} />);
    fireEvent.click(screen.getByRole("button", { name: "Edit Deal Price" }));
    type("Deal Price", "750000");
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
    expect(screen.getByRole("alert").textContent).toBe("Alasan perubahan wajib diisi");
    expect(onSave).not.toHaveBeenCalled();
    type("Alasan perubahan Deal Price", "Salah input");
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith(750000, "Salah input"));
  });

  it("isian tetap terbuka bila gagal disimpan", async () => {
    render(<PriceCell label="Deal Price" value={null} disabled={false} onSave={() => Promise.resolve(false)} />);
    fireEvent.click(screen.getByRole("button", { name: "Isi Deal Price" }));
    type("Deal Price", "5");
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
    await screen.findByText("Gagal menyimpan, coba lagi");
  });
});
