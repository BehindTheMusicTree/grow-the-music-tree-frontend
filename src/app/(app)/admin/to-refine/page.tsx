import { redirect } from "next/navigation";
import { Page } from "@behindthemusictree/ui";
import ToRefineList from "@components/features/to-refine/ToRefineList";
import { auth } from "@lib/auth";

export default async function ToRefinePage() {
  const session = await auth();
  if (!session || session.error) redirect("/admin");

  return (
    <Page title="To refine" data-page="admin-to-refine">
      <div className="flex flex-col gap-4 p-4">
        <p>
          These songs are attached to an umbrella genre. Choose a precise subgenre: they leave the list
          as soon as they have one.
        </p>
        <ToRefineList />
      </div>
    </Page>
  );
}
