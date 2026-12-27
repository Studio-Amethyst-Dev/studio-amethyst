import { describe, expect, it } from "vite-plus/test";

import { parseSkillLink, skillCommands, skillFolders } from "./skillInstall.ts";

describe("skill links", () => {
  it("reads the links and commands skills are shared with", () => {
    const github = { kind: "github", repo: "me/tools", ref: "HEAD", folder: "", skill: null };
    expect(parseSkillLink("https://github.com/me/tools.git")).toEqual(github);
    expect(parseSkillLink("npx skills add me/tools --skill pdf")).toEqual({
      ...github,
      skill: "pdf",
    });
    expect(parseSkillLink("https://skills.sh/me/tools/pdf")).toEqual({ ...github, skill: "pdf" });
    expect(parseSkillLink("https://github.com/me/tools/blob/main/skills/pdf/SKILL.md")).toEqual({
      ...github,
      ref: "main",
      folder: "skills/pdf",
    });
    expect(parseSkillLink("npx -y @scope/skill")).toEqual({ kind: "npm", name: "@scope/skill" });
    expect(parseSkillLink("http://example.com/SKILL.md")).toBeNull();
  });

  it("keeps the folder a link asks for", () => {
    const paths = ["skills/pdf/SKILL.md", "skills/doc/SKILL.md", "README.md"];
    expect(skillFolders(paths, "", "pdf")).toEqual(["skills/pdf"]);
    expect(skillFolders(paths, "skills/doc", null)).toEqual(["skills/doc"]);
  });
});

describe("skill commands", () => {
  it("lists the commands a SKILL.md documents and leaves paths and routes out", () => {
    const document = [
      "---",
      "description: Keeps changes small",
      "argument-hint: [lite|full]",
      "---",
      "Read `/tmp/log` and call `/api` first.",
      "- `/lazy lite` — the gentle level",
      "## Commands",
      "| `/lazy-review` | Reviews a diff |",
    ].join("\n");

    expect(skillCommands("lazy", document)).toEqual([
      { command: "/lazy", description: "Keeps changes small", example: "/lazy [lite|full]" },
      { command: "/lazy lite", description: "the gentle level", example: "/lazy lite" },
      { command: "/lazy-review", description: "Reviews a diff", example: null },
    ]);
  });
});
