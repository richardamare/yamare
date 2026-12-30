import { expect, it, vi } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import { render } from "../../../test/render";
import { TunnelLimitAlert, TunnelUsage } from "./TunnelUsage";

it("shows usage without guessing the self-hosted relay's capacity", async () => {
  await using screen = await render(<TunnelUsage used={4} />);
  expect(screen.container.textContent).toContain("Active tunnels 4");
  expect(screen.container.textContent).not.toContain(" of ");
  expect(screen.container.querySelector("a, button")).toBeNull();
});

it("offers only tunnel management at the actual cap", async () => {
  const onManage = vi.fn();
  await using screen = await render(
    <>
      <TunnelUsage used={7} limit={7} />
      <TunnelLimitAlert onManageTunnels={onManage} />
    </>,
  );
  expect(screen.container.textContent).toContain("7 of 7 tunnels in use");
  expect(screen.container.querySelector("a")).toBeNull();
  expect(screen.container.textContent).not.toMatch(/upgrade|subscription|T3 Chat/i);
  await userEvent.click(screen.getByRole("button", { name: "Manage tunnels" }));
  expect(onManage).toHaveBeenCalledOnce();
});
