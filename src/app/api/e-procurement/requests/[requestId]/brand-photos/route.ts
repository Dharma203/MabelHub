import { NextResponse } from "next/server";
import clientPromise, { getDbName } from "@/lib/mongodb";
import { assertLoggedIn } from "@/lib/auth-server";
import { canViewRequest } from "@/lib/eproc-access";
import { photoView, type PhotoKeys } from "@/lib/eproc-photos";

type RequestPhotoAccess = {
  brandPhotos?: Record<string, string>;
  brandPhotoKeys?: Record<string, PhotoKeys>;
  createdBy?: { userId?: string };
  assignedTo?: { userId?: string };
  items?: Array<{ subKategori?: string }>;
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
        brandPhotoKeys: 1,
        "createdBy.userId": 1,
        "assignedTo.userId": 1,
        items: 1,
        claims: 1,
        statusUsulan: 1,
        tanggalSubmit: 1,
      },
    },
  );
  if (!doc) {
    return NextResponse.json(
      { error: "Request tidak ditemukan" },
      { status: 404 },
    );
  }

  if (!(await canViewRequest(db, auth.session, doc))) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }

  return NextResponse.json(
    photoView({ ...doc, requestId: decodeURIComponent(requestId) }),
  );
}
