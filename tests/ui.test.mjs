import test from "node:test";
import assert from "node:assert/strict";
import { fixture } from "./fixture.mjs";

function setup(t) {
  const repo = fixture();
  t.after(repo.close);
  const hits = (...args) =>
    repo.check(...args).findings.filter((item) => item.rule === "no-stale-ui-assertion");
  return { ...repo, hits };
}

test("deleting multiline UI text reports an unchanged test and respects the baseline", (t) => {
  const { put, git, commit, hits } = setup(t);
  put("view.tsx", "export const view = <button>Delete\n  account</button>;");
  put("view.test.tsx", "expect(screen.queryByText('Delete account')).toBeNull();");
  commit();
  assert.deepEqual(hits(), []);
  git("rm", "view.tsx");
  const [hit] = hits("--base", "HEAD", "--preset", "strict");
  assert.equal(hit.path, "view.test.tsx");
  assert.equal(hit.severity, "error");
  commit();
  git("mv", "view.test.tsx", "renamed.test.tsx");
  assert.deepEqual(hits("--base", "HEAD"), []);
  put("renamed.test.tsx", "expect(screen.queryByText('Another label')).toBeNull();");
  assert.equal(hits("--base", "HEAD")[0].severity, "warn");
  put(".anti-slop.json", '{"rules":{"no-stale-ui-assertion":"off"}}');
  assert.deepEqual(hits(), []);
});

test("titles, comments and other negative checks cannot supply a missing label", (t) => {
  const { put, hits } = setup(t);
  put(
    "page.test.ts",
    `
    it.each([true, false])("hides Old action", () => {
      expect(screen.queryByRole("checkbox", { name: "Old action" })).toBeNull();
    });
    test.concurrent("hides Old action", () => {
      expect(within(panel).queryByText(/^Old action$/i)).not.toBeInTheDocument();
    });
    expect(screen.queryAllByLabelText("Old action")).toHaveLength(0);
  `,
  );
  put("other.spec.ts", "const value = 'Old action';");
  put("view.ts", "// Old action");
  assert.deepEqual(
    hits().map((item) => item.line),
    [3, 6, 8],
  );
});

test("allows data, permission, and state checks and skips dynamic queries", (t) => {
  const { put, hits } = setup(t);
  put("view.tsx", "export const view = <button aria-label='Delete' />;");
  put(
    "form.test.tsx",
    `
    expect(screen.queryByRole('button', {name:'Delete'})).toBeNull();
    it.each(['Secret'])('protects %s', () => {
      expect(screen.queryByText('Secret')).not.toBeInTheDocument();
    });
    render(<Form token="private value" />);
    expect(screen.queryByText('private value')).not.toBeInTheDocument();
    user.click(screen.getByText('Cancel'));
    expect(screen.queryByText('Cancel')).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByLabelText(name)).toBeNull();
    expect(screen.queryByText(/item [0-9]+/)).toBeNull();
    expect(save).not.toHaveBeenCalled();
  `,
  );
  assert.deepEqual(hits(), []);
});
