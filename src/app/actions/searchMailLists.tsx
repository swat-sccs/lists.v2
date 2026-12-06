"use server";

import { prisma } from "@/app/lib/prisma";
import { Prisma } from "@/generated/prisma/client";
import { MailingList } from "@/app/types/types";
import { auth } from "@/app/lib/auth";

const ITEMS_PER_PAGE = 10;

// Mailman role constants
const ROLE_MEMBER = 1;
const ROLE_OWNER = 2;

// Get list_ids where the signed-in user has a specific role (member by default).
// This file is "use server", so every export is callable from the browser: never
// accept an email from the caller, or anyone could enumerate others' lists.
export async function getUserListIds(role?: number): Promise<string[]> {
  const session = await auth();
  const userEmail = session?.user?.email;
  if (!userEmail) return [];
  return listIdsForEmail(userEmail, role === ROLE_OWNER ? ROLE_OWNER : ROLE_MEMBER);
}

async function listIdsForEmail(email: string, role: number): Promise<string[]> {
  let memberships;
  try {
    memberships = await prisma.member.findMany({
      where: {
        address: { email },
        role,
      },
      select: { list_id: true },
    });
  } catch (error) {
    console.error("getUserListIds ERROR:", error);
    return [];
  }

  return memberships
    .map((m) => m.list_id)
    .filter((id): id is string => id !== null);
}

// Helper to map database row to MailingList type
function mapToMailingList(row: {
  advertised: boolean | null;
  display_name: string | null;
  list_name: string | null;
  mail_host: string | null;
  list_id: string | null;
  volume: number | null;
  description: string | null;
  member_count?: number | bigint | null;
}): MailingList {
  return {
    advertised: row.advertised ?? false,
    display_name: row.display_name ?? "",
    fqdn_listname: `${row.list_name}@${row.mail_host}`,
    list_id: row.list_id ?? "",
    list_name: row.list_name ?? "",
    mail_host: row.mail_host ?? "",
    member_count: Number(row.member_count ?? 0),
    volume: row.volume ?? 0,
    description: row.description ?? "",
    self_link: "",
    http_etag: "",
  };
}

type ListRow = {
  list_name: string | null;
  mail_host: string | null;
  list_id: string | null;
  display_name: string | null;
  description: string | null;
  advertised: boolean | null;
  volume: number | null;
  member_count: bigint;
};

// Turn free text into a prefix-matching tsquery. Punctuation is dropped so input
// like "c++" or "a & b" cannot produce a to_tsquery syntax error.
function toPrefixQuery(term: string): string {
  return term
    .slice(0, 200)
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length > 0)
    .slice(0, 10)
    .map((word) => `${word}:*`)
    .join(" & ");
}

export async function searchMailLists(
  term?: string,
  filter?: string,
  page: number = 1,
): Promise<{
  /** Lists matching the current search and filter. */
  totalSize: number;
  /** All advertised lists, for the "All" tab label. */
  allCount: number;
  totalPages: number;
  mailingLists: MailingList[];
}> {
  const empty = { totalSize: 0, allCount: 0, totalPages: 0, mailingLists: [] };
  const currentPage = Number.isSafeInteger(page) && page > 0 ? Math.min(page, 10_000) : 1;
  const offset = (currentPage - 1) * ITEMS_PER_PAGE;
  const session = await auth();

  const userEmail = session?.user?.email;

  // Determine role filter based on filter prop
  let userListIds: string[] | null = null;
  if (userEmail && filter && filter !== "all") {
    const role =
      filter === "owner"
        ? ROLE_OWNER
        : filter === "member"
          ? ROLE_MEMBER
          : undefined;
    if (role !== undefined) {
      userListIds = await listIdsForEmail(userEmail, role);
      if (userListIds.length === 0) {
        return empty;
      }
    }
  }
  let allCount = 0;
  try {
    allCount = await prisma.mailinglist.count({
      where: {
        advertised: true,
      },
    });
  } catch (error) {
    console.error("searchMailLists ERROR:", error);
  }

  const listIdFilter = userListIds
    ? Prisma.sql`AND list_id = ANY(${userListIds}::text[])`
    : Prisma.empty;
  const formattedTerm = term ? toPrefixQuery(term) : "";
  if (term?.trim() && !formattedTerm) {
    return { ...empty, allCount };
  }
  const document = Prisma.sql`to_tsvector('english', COALESCE(list_name, '') || ' ' || COALESCE(display_name, '') || ' ' || COALESCE(description, ''))`;
  const searchFilter = formattedTerm
    ? Prisma.sql`AND ${document} @@ to_tsquery('english', ${formattedTerm})`
    : Prisma.empty;
  const ordering = formattedTerm
    ? Prisma.sql`ORDER BY ts_rank(${document}, to_tsquery('english', ${formattedTerm})) DESC, list_name ASC`
    : Prisma.sql`ORDER BY list_name ASC`;

  try {
    const [countResult, results] = await Promise.all([
      prisma.$queryRaw<Array<{ count: bigint }>>`
        SELECT COUNT(*) as count
        FROM mailinglist
        WHERE advertised = true
          ${listIdFilter}
          ${searchFilter}
      `,
      prisma.$queryRaw<Array<ListRow>>`
        SELECT
          list_name, mail_host, list_id, display_name, description, advertised, volume,
          (SELECT COUNT(*) FROM member WHERE member.list_id = mailinglist.list_id) as member_count
        FROM mailinglist
        WHERE advertised = true
          ${listIdFilter}
          ${searchFilter}
        ${ordering}
        LIMIT ${ITEMS_PER_PAGE}
        OFFSET ${offset}
      `,
    ]);
    const totalSize = Number(countResult[0]?.count ?? 0);
    return {
      totalSize,
      allCount,
      totalPages: Math.ceil(totalSize / ITEMS_PER_PAGE),
      mailingLists: results.map(mapToMailingList),
    };
  } catch (error) {
    console.error("searchMailLists ERROR:", error);
    return { ...empty, allCount };
  }
}
