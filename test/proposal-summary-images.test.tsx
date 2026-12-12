import { fireEvent, render, screen, within } from "@testing-library/react";

import { ProposalSummary } from "@/components/sales-proposal/proposal-summary";
import { emptyItem, type SalesProposal } from "@/lib/sales-proposal";

jest.mock("@/components/sales-proposal/proposal-preview", () => ({ ProposalPreview: () => null }));

const IMAGE = "/api/uploads/e-procurement/sls-videotron-1.jpg";

function proposal(lampiran: { url: string; caption: string }[], foto?: { url: string; caption: string }): SalesProposal {
  const item = { ...emptyItem("a"), nama: "Videotron", qty: 1, uom: "Unit", statusStok: "Ready" as const, harga: 1000, lampiran, foto };
  const actor = { userId: "u1", fullName: "Sales Satu" };
  return {
    noSurat: "001/SPH/XII/2026",
    tanggalSurat: "2026-12-12",
    perusahaan: "MBL",
    segmen: "B2B",
    pemohon: "RS Contoh",
    lokasi: "",
    modeHarga: "srp",
    showTkdn: false,
    showLink: false,
    showHargaTayang: false,
    showTotal: true,
    lokasiGambar: "lampiran",
    kolomLampiran: 1,
    terms: [],
    items: [item],
    sales: actor,
    revisi: 0,
    createdBy: actor,
    createdAt: new Date(),
    updatedAt: new Date(),
  } as SalesProposal;
}

describe("ProposalSummary: gambar produk", () => {
  it("menampilkan gambar produk dan memperbesarnya di popup", () => {
    render(<ProposalSummary requestId="REQ-1" proposal={proposal([{ url: IMAGE, caption: "Tampak depan" }])} />);
    fireEvent.click(screen.getByRole("button", { name: "Perbesar Tampak depan" }));
    expect(within(screen.getByRole("dialog")).getByRole("img", { name: "Tampak depan" })).toHaveAttribute("src", IMAGE);
  });

  it("produk tanpa gambar tidak menampilkan thumbnail", () => {
    render(<ProposalSummary requestId="REQ-1" proposal={proposal([])} />);
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });

  it("produk dari katalog menampilkan foto katalognya, bisa diperbesar", () => {
    const foto = { url: "/api/e-procurement/proposals/REQ-1/photo?key=k&size=full", caption: "" };
    render(<ProposalSummary requestId="REQ-1" proposal={proposal([], foto)} />);
    const button = screen.getByRole("button", { name: /Perbesar gambar Videotron 1/ });
    expect(within(button).getByRole("img")).toHaveAttribute("src", foto.url.replace("size=full", "size=thumb"));
    fireEvent.click(button);
    expect(within(screen.getByRole("dialog")).getByRole("img")).toHaveAttribute("src", foto.url);
  });
});
