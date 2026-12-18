import { redirect } from "next/navigation";

/** Daftar approval dipecah jadi tiga menu; alamat lama membuka yang pertama. */
export default function LeaderApprovalRequestPage() {
  redirect("/qms/leader/approval-menunggu");
}
