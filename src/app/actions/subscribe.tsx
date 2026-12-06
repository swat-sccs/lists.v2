"use server";

import { prisma } from "@/app/lib/prisma";
import { auth } from "@/app/lib/auth";
import axios from "axios";

type SubscriptionResult =
  | { status: "success" }
  | { status: "pending" }
  | { status: "error" };

// Mailman role enum value for a regular subscriber.
const ROLE_MEMBER = 1;

const mailmanAuth = () => ({
  username: process.env.MAILMAN_USER || "",
  password: process.env.MAILMAN_PASS || "",
});

function isValidListId(listID: unknown): listID is string {
  return typeof listID === "string" && listID.length > 0 && listID.length <= 255;
}

export async function Subscribe(listID: string): Promise<SubscriptionResult> {
  const session = await auth();
  const userEmail = session?.user?.email;
  if (!session || !userEmail || !isValidListId(listID)) {
    return { status: "error" };
  }

  // Only advertised lists are offered in the UI; refuse anything else so this
  // action cannot be used to join private lists directly.
  const list = await prisma.mailinglist.findFirst({
    where: { list_id: listID, advertised: true },
    select: { id: true },
  });
  if (!list) return { status: "error" };

  const apiLink = `${process.env.MAILMAN_API ?? ""}members`;
  const data = {
    list_id: listID,
    subscriber: userEmail,
    pre_verified: false,
    pre_confirmed: true,
    // Leave approval to the list's subscription policy so moderated lists
    // still require an owner to accept the request.
    pre_approved: false,
    send_welcome_message: true,
    display_name: session.user.name || "",
  };

  try {
    const response = await axios.post(apiLink, data, {
      timeout: 5000,
      auth: mailmanAuth(),
    });
    // 202 + token_owner means Mailman is waiting on a confirmation or moderator.
    if (response.status === 202 || response.data?.token_owner) {
      return { status: "pending" };
    }
    return { status: "success" };
  } catch (error) {
    const responseData = axios.isAxiosError(error) ? error.response?.data : null;
    const detail =
      typeof responseData === "string" ? responseData : JSON.stringify(responseData);

    if (
      axios.isAxiosError(error) &&
      error.response?.status === 409 &&
      detail?.includes("Subscription request already pending")
    ) {
      return { status: "pending" };
    }

    console.error("SUBSCRIBE ERROR:", responseData || error);
    return { status: "error" };
  }
}

export async function Unsubscribe(listID: string): Promise<SubscriptionResult> {
  const session = await auth();
  const userEmail = session?.user?.email;
  if (!session || !userEmail || !isValidListId(listID)) {
    return { status: "error" };
  }

  // Only remove the regular subscription. Without the role filter this could
  // delete the caller's owner or moderator record for the list instead.
  const membership = await prisma.member.findFirst({
    where: {
      list_id: listID,
      role: ROLE_MEMBER,
      address: { email: userEmail },
    },
    select: { member_id: true },
  });
  if (!membership?.member_id) return { status: "error" };

  try {
    const response = await axios.delete(
      `${process.env.MAILMAN_API ?? ""}members/${encodeURIComponent(membership.member_id)}`,
      { timeout: 5000, auth: mailmanAuth() },
    );
    if (response.status === 202 || response.data?.token_owner) {
      return { status: "pending" };
    }
    return { status: "success" };
  } catch (error) {
    console.error(
      "UNSUBSCRIBE ERROR:",
      axios.isAxiosError(error) ? error.response?.data || error.message : error,
    );
    return { status: "error" };
  }
}
