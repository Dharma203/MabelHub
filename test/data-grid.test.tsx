import { fireEvent, render, screen } from "@testing-library/react";

import { DataGrid, type DataGridColumn } from "@/components/data-grid/data-grid";

type Row = { id: string; name: string };

const COLUMNS: DataGridColumn<Row, "name">[] = [
  { id: "name", title: "Nama", width: 200, sortKey: "name", cell: (r) => r.name },
];

function renderGrid(rows: Row[], onSortChange = jest.fn()) {
  render(
    <DataGrid
      columns={COLUMNS}
      rows={rows}
      rowKey={(r) => r.id}
      sort={{ key: "name", dir: "asc" }}
      onSortChange={onSortChange}
      loading={false}
      empty="Data kosong"
      rowAction={{ width: 80, title: "Aksi", cell: (r) => <button type="button">Buka {r.id}</button> }}
    />,
  );
  return onSortChange;
}

describe("DataGrid", () => {
  it("menampilkan sel kolom dan aksi per baris", () => {
    renderGrid([{ id: "1", name: "Budi" }]);
    expect(screen.getByRole("cell", { name: "Budi" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Buka 1" })).toBeTruthy();
  });

  it("menampilkan isi kosong bila tidak ada baris", () => {
    renderGrid([]);
    expect(screen.getByText("Data kosong")).toBeTruthy();
  });

  it("mengirim kunci dan arah urut yang dipilih", async () => {
    const onSortChange = renderGrid([]);
    fireEvent.keyDown(screen.getByRole("button", { name: "Nama" }), { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Urutkan turun" }));
    expect(onSortChange).toHaveBeenCalledWith({ key: "name", dir: "desc" });
  });
});
