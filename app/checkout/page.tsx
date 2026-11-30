import { CheckoutPageContent } from "@/components/checkout/checkout-page-content"
import { requireUser } from "@/lib/auth"
import { getEmptyShippingDetails } from "@/lib/checkout/shipping"
import { createClient } from "@/lib/supabase/server"

export default async function CheckoutPage() {
  const user = await requireUser("/checkout")
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .single()
  const shippingDetails = data
    ? {
        firstName: data.first_name ?? "",
        lastName: data.last_name ?? "",
        department: data.department ?? "",
        province: data.province ?? "",
        district: data.district ?? "",
        address: data.address ?? "",
      }
    : getEmptyShippingDetails()
  return (
    <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <h1 className="mb-8 text-3xl font-semibold tracking-tight">
        Confirmación de pago simulado
      </h1>
      <CheckoutPageContent
        shippingDetails={shippingDetails}
        profileLoadFailed={Boolean(error)}
        userId={user.id}
      />
    </section>
  )
}
