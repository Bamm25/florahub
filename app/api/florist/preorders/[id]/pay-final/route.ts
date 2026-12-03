import { createPreOrderSnapPayment } from "@/lib/supply-chain/preorder-midtrans-routes";
import { withApiGuard } from "@/lib/middleware/withApiGuard";

type RouteParams = {
  params: Promise<{ id: string }>;
};

export const POST = withApiGuard(async (request: Request, { params }: RouteParams) => {
  const { id } = await params;
  return createPreOrderSnapPayment(request, id, "FINAL");
}, { entity: "HarvestPreOrder" });
