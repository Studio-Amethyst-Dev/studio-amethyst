import { describe, expect, it } from "vite-plus/test";

import { parseImportedSkill, skillName } from "./importSkill";

describe("skill import", () => {
  it("turns a title into a command name", () => {
    expect(skillName("Éclairage Néon !")).toBe("eclairage-neon");
    expect(skillName("  --  ")).toBe("");
  });

  it("reads the header of a skill file and falls back to its file name", () => {
    expect(
      parseImportedSkill(
        "fallback",
        '---\nname: blender\ndescription: "3D: scenes"\n---\n\nDo it.',
      ),
    ).toMatchObject({ name: "blender", description: "3D: scenes", instructions: "Do it." });
    expect(parseImportedSkill("My Notes", "# Only instructions")).toMatchObject({
      name: "my-notes",
      description: "",
      instructions: "# Only instructions",
    });
  });
});
