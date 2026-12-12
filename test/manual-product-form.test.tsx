import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import { ManualProductForm } from "@/components/sales-proposal/product-picker";
import { uploadProposalPhoto } from "@/lib/proposal-photo-client";

jest.mock("@/lib/proposal-photo-client", () => ({ uploadProposalPhoto: jest.fn() }));

const IMAGE = "blob:http://localhost/foto";
const UPLOADED = { url: IMAGE, caption: "", fotoKey: "e-procurement/2026/12/a.webp", thumbKey: "e-procurement/2026/12/a_thumb.webp", token: "t" };
const mockCompress = uploadProposalPhoto as jest.MockedFunction<typeof uploadProposalPhoto>;

function fillRequired() {
  fireEvent.change(screen.getByLabelText(/Merek \/ Nama Produk/), { target: { value: "Videotron" } });
  fireEvent.change(screen.getByLabelText(/Harga Final/), { target: { value: "15000000" } });
}

describe("ManualProductForm: gambar produk", () => {
  beforeEach(() => mockCompress.mockReset());

  it("gambar yang diunggah ikut masuk ke lampiran produk (key storage), lalu form dikosongkan", async () => {
    mockCompress.mockResolvedValue(UPLOADED);
    const onAdd = jest.fn();
    render(<ManualProductForm history={[]} onAdd={onAdd} />);
    fillRequired();

    fireEvent.change(screen.getByLabelText(/Pilih Gambar/), {
      target: { files: [new File(["x"], "foto.png", { type: "image/png" })] },
    });
    expect(await screen.findByRole("img", { name: "Pratinjau gambar produk" })).toHaveAttribute("src", IMAGE);

    fireEvent.click(screen.getByRole("button", { name: /Tambah ke Keranjang/ }));
    expect(onAdd).toHaveBeenCalledWith(
      expect.objectContaining({ nama: "Videotron", lampiran: [UPLOADED] }),
    );
    expect(screen.queryByRole("img", { name: "Pratinjau gambar produk" })).not.toBeInTheDocument();
  });

  it("tanpa gambar: lampiran kosong", () => {
    const onAdd = jest.fn();
    render(<ManualProductForm history={[]} onAdd={onAdd} />);
    fillRequired();
    fireEvent.click(screen.getByRole("button", { name: /Tambah ke Keranjang/ }));
    expect(onAdd).toHaveBeenCalledWith(expect.objectContaining({ lampiran: [] }));
  });

  it("gambar bisa dihapus sebelum ditambahkan", async () => {
    mockCompress.mockResolvedValue(UPLOADED);
    const onAdd = jest.fn();
    render(<ManualProductForm history={[]} onAdd={onAdd} />);
    fillRequired();
    fireEvent.change(screen.getByLabelText(/Pilih Gambar/), {
      target: { files: [new File(["x"], "foto.png", { type: "image/png" })] },
    });
    fireEvent.click(await screen.findByRole("button", { name: "Hapus gambar produk" }));
    fireEvent.click(screen.getByRole("button", { name: /Tambah ke Keranjang/ }));
    expect(onAdd).toHaveBeenCalledWith(expect.objectContaining({ lampiran: [] }));
  });

  it("unggah gagal: menampilkan pesan dan tidak menyimpan gambar", async () => {
    mockCompress.mockRejectedValue(new Error("Gagal mengunggah foto"));
    render(<ManualProductForm history={[]} onAdd={jest.fn()} />);
    fireEvent.change(screen.getByLabelText(/Pilih Gambar/), {
      target: { files: [new File(["x"], "foto.png", { type: "image/png" })] },
    });
    await waitFor(() => expect(screen.getByText(/Gagal mengunggah foto/)).toBeInTheDocument());
    expect(screen.queryByRole("img", { name: "Pratinjau gambar produk" })).not.toBeInTheDocument();
  });
});
