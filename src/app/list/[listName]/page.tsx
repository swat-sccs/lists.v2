//list/[listName]/page.tsx

import { notFound } from "next/navigation";
import { getMailList } from "@/app/actions/getMailList";
import ListInfo from "@/app/components/ListInfo";

export default async function List({
  params,
}: {
  params: Promise<{ listName: string }>;
}) {
  const { listName } = await params;
  const listData = await getMailList(listName);
  if (!listData) notFound();

  return (
    <div className="flex flex-col gap-4 h-full ">
      <ListInfo mailingListInfo={listData} />
    </div>
  );
}
