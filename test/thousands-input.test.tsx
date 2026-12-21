import { useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { ThousandsInput } from "@/components/ui/thousands-input";
import { MoneyInput } from "@/components/sales-proposal/money-input";

function Harness({ initial, money }: { initial: number | ""; money?: boolean }) {
  const [v, setV] = useState<number | "">(initial);
  return (
    <>
      {money ? <MoneyInput aria-label="n" value={v} onChange={setV} /> : <ThousandsInput aria-label="n" value={v} onValueChange={setV} />}
      <output data-testid="out">{String(v)}</output>
    </>
  );
}

const field = () => screen.getByLabelText("n") as HTMLInputElement;
const select = (el: HTMLInputElement, from: number, to = from) => {
  el.focus();
  el.setSelectionRange(from, to);
};

describe.each([["ThousandsInput", false], ["MoneyInput", true]])("%s", (_name, money) => {
  it("mengetik di tengah tidak melempar caret ke akhir", async () => {
    const user = userEvent.setup();
    render(<Harness initial={22000000} money={money} />);
    expect(field().value).toBe("22.000.000");
    select(field(), 3); // 22.|000.000
    await user.keyboard("5");
    expect(screen.getByTestId("out").textContent).toBe("225000000");
    expect(field().value).toBe("225.000.000");
    expect(field().selectionStart).toBe(3);
    await user.keyboard("6");
    expect(field().value).toBe("2.256.000.000");
    expect(field().selectionStart).toBe(5);
  });

  it("mengganti angka 0 di tengah: 22000000 -> 22569000", async () => {
    const user = userEvent.setup();
    render(<Harness initial={22000000} money={money} />);
    select(field(), 3, 6); // 22.[000].000
    await user.keyboard("569");
    expect(screen.getByTestId("out").textContent).toBe("22569000");
    expect(field().value).toBe("22.569.000");
    expect(field().selectionStart).toBe(6); // 22.569|.000
  });

  it("backspace pada titik pemisah menggeser caret ke kiri tanpa mengubah angka", async () => {
    const user = userEvent.setup();
    render(<Harness initial={22000000} money={money} />);
    select(field(), 3); // 22.|000.000
    await user.keyboard("{Backspace}");
    expect(screen.getByTestId("out").textContent).toBe("22000000");
    expect(field().value).toBe("22.000.000");
    expect(field().selectionStart).toBe(2);
  });

  it("mengosongkan dan mengetik dari awal tetap benar", async () => {
    const user = userEvent.setup();
    render(<Harness initial="" money={money} />);
    await user.type(field(), "1500");
    expect(field().value).toBe("1.500");
    expect(screen.getByTestId("out").textContent).toBe("1500");
  });
});
