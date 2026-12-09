import { NextResponse } from "next/server";
import clientPromise, { getDbName } from "@/lib/mongodb";
import { assertLoggedIn } from "@/lib/auth-server";

type RequestPhotoAccess = {
  brandPhotos?: Record<string, string>;
  createdBy?: { userId?: string };
  assignedTo?: { userId?: string };
};

export async function GET(
  req: Request,
  { params }: { params: Promise<{ requestId: string }> },
) {
  const auth = assertLoggedIn(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { requestId } = await params;
  const client = await clientPromise;
  const db = client.db(getDbName());
  const doc = await db.collection<RequestPhotoAccess>("eproc_requests").findOne(
    { requestId: decodeURIComponent(requestId) },
    {
      projection: {
        _id: 0,
        brandPhotos: 1,
        "createdBy.userId": 1,
        "assignedTo.userId": 1,
      },
    },
  );
  if (!doc) {
    return NextResponse.json(
      { error: "Request tidak ditemukan" },
      { status: 404 },
    );
  }

  const { role, userId } = auth.session;
  if (
    role !== "SUPERADMIN" &&
    role !== "ADMIN" &&
    doc.createdBy?.userId !== userId &&
    doc.assignedTo?.userId !== userId
  ) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }

  return NextResponse.json({ brandPhotos: doc.brandPhotos ?? {} });
}
