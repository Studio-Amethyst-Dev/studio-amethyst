import { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";
import { createFileRoute } from "@tanstack/react-router";

import { ProjectPage } from "../components/claudeProject/ProjectPage";
import { SidebarInset } from "../components/ui/sidebar";

function ProjectRoute() {
  const { environmentId, projectId } = Route.useParams();
  return (
    <SidebarInset className="h-dvh min-h-0 overflow-hidden overscroll-y-none">
      <ProjectPage
        key={`${environmentId}:${projectId}`}
        environmentId={EnvironmentId.make(environmentId)}
        projectId={ProjectId.make(projectId)}
      />
    </SidebarInset>
  );
}

export const Route = createFileRoute("/_chat/project/$environmentId/$projectId")({
  component: ProjectRoute,
});
