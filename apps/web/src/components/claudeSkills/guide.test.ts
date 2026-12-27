import { describe, expect, it } from "vite-plus/test";

import { matchSkills, parseMySkillsCommand } from "./guide";

describe("/my-skills", () => {
  it("reads the command and finds skills by part of their name", () => {
    expect(parseMySkillsCommand(" /my-skills ")).toBe("");
    expect(parseMySkillsCommand("/My-Skills Front")).toBe("Front");
    expect(parseMySkillsCommand("/my-skillset")).toBeNull();
    const skills = [{ name: "frontend-design" }, { name: "design" }];
    expect(matchSkills(skills, "FRONT")).toEqual([skills[0]]);
    expect(matchSkills(skills, "design")).toEqual([skills[1]]);
  });
});
