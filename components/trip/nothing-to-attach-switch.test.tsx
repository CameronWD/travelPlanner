import * as React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const { refreshMock } = vi.hoisted(() => ({ refreshMock: vi.fn() }));

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: refreshMock }) }));
vi.mock("@/server/actions/booking-confirmation", () => ({
  setNothingToAttach: vi.fn(async () => ({ success: true })),
}));

import { setNothingToAttach } from "@/server/actions/booking-confirmation";
import { NothingToAttachSwitch } from "./nothing-to-attach-switch";

function Harness({ kind = "ITEM", id = "i1", value }: { kind?: "ITEM" | "TRANSPORT" | "ACCOMMODATION"; id?: string; value: boolean }) {
  const [v, setV] = React.useState(value);
  return <NothingToAttachSwitch kind={kind} id={id} value={v} onChange={setV} />;
}

describe("NothingToAttachSwitch", () => {
  beforeEach(() => vi.clearAllMocks());

  it("is a labelled tick box reflecting the stored value", () => {
    render(<Harness kind="ITEM" id="i1" value={true} />);
    expect(screen.getByRole("checkbox", { name: "No ticket or file needed" })).toBeChecked();
  });

  it("saves the toggled value at once and does not refresh a second time", async () => {
    render(<Harness kind="TRANSPORT" id="t1" value={false} />);
    await userEvent.click(screen.getByRole("checkbox", { name: "No ticket or file needed" }));
    const box = screen.getByRole("checkbox", { name: "No ticket or file needed" });
    await waitFor(() => expect(box).not.toBeDisabled());
    expect(setNothingToAttach).toHaveBeenCalledWith("TRANSPORT", "t1", true);
    expect(box).toBeChecked();
    expect(refreshMock).not.toHaveBeenCalled();
  });

  it("switching it off saves false", async () => {
    render(<Harness kind="ACCOMMODATION" id="a1" value={true} />);
    await userEvent.click(screen.getByRole("checkbox", { name: "No ticket or file needed" }));
    await waitFor(() => expect(setNothingToAttach).toHaveBeenCalledWith("ACCOMMODATION", "a1", false));
  });

  it("shows the server's reason and does not refresh when it refuses", async () => {
    vi.mocked(setNothingToAttach).mockResolvedValueOnce({ success: false, errors: { _: ["Not allowed."] } });
    render(<Harness kind="ITEM" id="i1" value={false} />);
    await userEvent.click(screen.getByRole("checkbox", { name: "No ticket or file needed" }));
    expect(await screen.findByText("Not allowed.")).toBeInTheDocument();
    expect(refreshMock).not.toHaveBeenCalled();
  });
});
