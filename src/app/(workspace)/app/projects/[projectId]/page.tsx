import { WorkspaceProjectDetail } from "@/components/workspace-project-detail";

type ProjectPageProps = { params: Promise<{ projectId: string }> };

export default async function ProjectPage({ params }: ProjectPageProps) {
  const { projectId } = await params;
  return <WorkspaceProjectDetail projectId={projectId} section="overview" />;
}
