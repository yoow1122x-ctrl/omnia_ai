import { WorkspaceProjectDetail } from "@/components/workspace-project-detail";

type ProjectFilesPageProps = { params: Promise<{ projectId: string }> };

export default async function ProjectFilesPage({ params }: ProjectFilesPageProps) {
  const { projectId } = await params;
  return <WorkspaceProjectDetail projectId={projectId} section="files" />;
}
