import { createFileRoute } from "@tanstack/react-router";
import { ProductForm } from "@/components/admin/ProductForm";

export const Route = createFileRoute("/admin/products/$id")({
  component: function EditProduct() {
    const { id } = Route.useParams();
    return <ProductForm productId={id} />;
  },
});
