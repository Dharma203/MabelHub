import { fireEvent, render, screen } from "@testing-library/react";

import { ResizableHead } from "@/components/ui/resizable-head";

function renderHead(props: Partial<React.ComponentProps<typeof ResizableHead>> = {}) {
  const onResize = jest.fn();
  render(
    <table>
      <thead>
        <tr>
          <ResizableHead title="Lokasi" width={200} defaultWidth={180} onResize={onResize} {...props} />
        </tr>
      </thead>
    </table>,
  );
  return { onResize, handle: screen.getByRole("separator", { name: "Ubah lebar kolom Lokasi" }) };
}

describe("ResizableHead", () => {
  it("menawarkan pilihan urutan dan mengirim arah yang dipilih", async () => {
    const onSort = jest.fn();
    renderHead({ onSort });

    fireEvent.keyDown(screen.getByRole("button", { name: "Lokasi" }), { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Urutkan turun" }));

    expect(onSort).toHaveBeenCalledWith("desc");
  });

  it("tidak menampilkan menu bila kolom tidak bisa diurutkan", () => {
    renderHead();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByRole("columnheader").getAttribute("aria-sort")).toBeNull();
  });

  it("menandai arah urut aktif", () => {
    renderHead({ onSort: jest.fn(), sortDir: "asc" });
    expect(screen.getByRole("columnheader").getAttribute("aria-sort")).toBe("ascending");
  });

  it("mengubah lebar lewat keyboard dan reset lewat klik dua kali", () => {
    const { onResize, handle } = renderHead();

    fireEvent.keyDown(handle, { key: "ArrowRight" });
    expect(onResize).toHaveBeenLastCalledWith(216);

    fireEvent.doubleClick(handle);
    expect(onResize).toHaveBeenLastCalledWith(180);
  });

  it("tidak mengecil di bawah lebar minimum", () => {
    const { onResize, handle } = renderHead({ width: 65 });
    fireEvent.keyDown(handle, { key: "ArrowLeft" });
    expect(onResize).toHaveBeenLastCalledWith(60);
  });
});
