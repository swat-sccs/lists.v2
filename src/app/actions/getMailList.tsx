"use server";

import { prisma } from "@/app/lib/prisma";
import { auth } from "@/app/lib/auth";

export type ListDetails = {
  list_id: string;
  list_name: string;
  mail_host: string;
  display_name: string;
  description: string;
  created_at: Date | null;
  last_post_at: Date | null;
  memberCount: number;
};

/**
 * Returns the public details of a list. This is a Server Action (callable
 * directly from the browser), so it must only ever return fields that are safe
 * to show to anyone: the mailinglist row also holds moderator_password and
 * private configuration. Unadvertised lists are only visible to people who
 * already have a role on them.
 */
export async function getMailList(id?: string): Promise<ListDetails | null> {
  if (typeof id !== "string" || !id || id.length > 255) return null;

  const mailingList = await prisma.mailinglist.findFirst({
    where: { list_id: id },
    select: {
      list_id: true,
      list_name: true,
      mail_host: true,
      display_name: true,
      description: true,
      created_at: true,
      last_post_at: true,
      advertised: true,
    },
  });
  if (!mailingList) return null;

  if (!mailingList.advertised) {
    const session = await auth();
    const email = session?.user?.email;
    if (!email) return null;
    const membership = await prisma.member.findFirst({
      where: { list_id: id, address: { email } },
      select: { id: true },
    });
    if (!membership) return null;
  }

  //count how many members are associated with this list
  const memberCount = await prisma.member.count({
    where: {
      list_id: id,
    },
  });

  return {
    list_id: mailingList.list_id ?? id,
    list_name: mailingList.list_name ?? "",
    mail_host: mailingList.mail_host ?? "",
    display_name: mailingList.display_name ?? "",
    description: mailingList.description ?? "",
    created_at: mailingList.created_at,
    last_post_at: mailingList.last_post_at,
    memberCount,
  };
}
