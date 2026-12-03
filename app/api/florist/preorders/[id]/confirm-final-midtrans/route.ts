import { confirmPreOrderMidtransPayment } from "@/lib/supply-chain/preorder-midtrans-routes";
import { withApiGuard } from "@/lib/middleware/withApiGuard";

type RouteParams = {
  params: Promise<{ id: string }>;
};

export const PATCH = withApiGuard(async (request: Request, { params }: RouteParams) => {
  const { id } = await params;
  return confirmPreOrderMidtransPayment(request, id, "FINAL");
}, { entity: "HarvestPreOrder", skipSuccessAudit: true });
