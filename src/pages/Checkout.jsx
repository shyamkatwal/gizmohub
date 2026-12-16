import { useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { CheckCircle2, LockKeyhole, LoaderCircle } from "lucide-react";
import { useCart } from "../context/CartContext";
import { supabase } from "../lib/supabase";

const money = (n) => `रू ${n.toLocaleString("en-IN")}`;

export default function Checkout() {
  const { items, total, clearCart } = useCart();

  const [done, setDone] = useState(false);
  const [loading, setLoading] = useState(false);
  const [submitError, setSubmitError] = useState("");

  const [form, setForm] = useState({
    name: "",
    email: "",
    phone: "",
    city: "Kathmandu",
    district: "Kathmandu",
    address: "",
    payment: "esewa",
  });

  const [errors, setErrors] = useState({});

  const delivery = total >= 5000 ? 0 : 150;
  const grandTotal = total + delivery;

  const update = (e) => {
    setForm({
      ...form,
      [e.target.name]: e.target.value,
    });
  };

  if (!items.length && !done) {
    return <Navigate to="/cart" replace />;
  }

  const submit = async (e) => {
    e.preventDefault();

    const err = {};

    if (!form.name.trim()) {
      err.name = "Enter your name.";
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) {
      err.email = "Enter a valid email.";
    }

    if (!/^[0-9+\-\s]{7,15}$/.test(form.phone)) {
      err.phone = "Enter a valid phone number.";
    }

    if (!form.address.trim()) {
      err.address = "Enter your delivery address.";
    }

    if (!form.city.trim()) {
      err.city = "Enter your city.";
    }

    if (!form.district.trim()) {
      err.district = "Enter your district.";
    }

    setErrors(err);
    setSubmitError("");

    if (Object.keys(err).length > 0) return;

    // Cash on Delivery demo
    if (form.payment === "cod") {
      setDone(true);
      clearCart();
      return;
    }

    // eSewa payment initiation

    try {
      setLoading(true);

      // Khalti payment initiation
      if (form.payment === "khalti") {
        const { data, error } = await supabase.functions.invoke(
          "khalti-initiate",
          {
            body: {
              items: items.map((item) => ({
                product_id: String(item.id),
                quantity: item.quantity,
              })),

              delivery: {
                full_name: form.name.trim(),
                email: form.email.trim(),
                phone: form.phone.trim(),
                address: form.address.trim(),
                city: form.city.trim(),
                district: form.district.trim(),
              },
            },
          },
        );

        if (error) throw error;

        if (!data?.success || !data?.paymentUrl || !data?.pidx) {
          throw new Error(data?.error || "Unable to start Khalti payment.");
        }

        // Redirect to Khalti's payment page.
        window.location.assign(data.paymentUrl);
        return;
      }

      // Existing eSewa payment initiation
      const { data, error } = await supabase.functions.invoke(
        "esewa-initiate",
        {
          body: {
            items: items.map((item) => ({
              product_id: String(item.id),
              quantity: item.quantity,
            })),

            delivery: {
              full_name: form.name.trim(),
              email: form.email.trim(),
              phone: form.phone.trim(),
              address: form.address.trim(),
              city: form.city.trim(),
              district: form.district.trim(),
            },
          },
        },
      );

      if (error) throw error;

      if (!data?.success || !data?.paymentUrl || !data?.paymentFields) {
        throw new Error(data?.error || "Unable to start eSewa payment.");
      }

      // Create a POST form for eSewa.
      const paymentForm = document.createElement("form");

      paymentForm.method = "POST";
      paymentForm.action = data.paymentUrl;

      Object.entries(data.paymentFields).forEach(([key, value]) => {
        const input = document.createElement("input");

        input.type = "hidden";
        input.name = key;
        input.value = String(value);

        paymentForm.appendChild(input);
      });

      document.body.appendChild(paymentForm);

      paymentForm.submit();
    } catch (error) {
      console.error("Checkout error:", error);

      setSubmitError(
        error.message || "Something went wrong. Please try again.",
      );

      setLoading(false);
    }
  };

  if (done) {
    return (
      <main className="mx-auto grid min-h-[60vh] max-w-3xl place-items-center px-4 py-16">
        <div className="w-full rounded-[2rem] bg-white p-8 text-center shadow-sm sm:p-12">
          <CheckCircle2 className="mx-auto text-green-500" size={54} />

          <p className="mt-5 text-xs font-extrabold uppercase tracking-widest text-green-600">
            Demo order created
          </p>

          <h1 className="mt-2 font-[Outfit] text-3xl font-extrabold">
            Thanks, {form.name.split(" ")[0]}!
          </h1>

          <p className="mt-3 text-slate-500">
            This is a Cash on Delivery frontend demo. No server order or payment
            has been processed yet.
          </p>

          <p className="mt-5 rounded-xl bg-violet-50 p-4 text-sm">
            {form.address}, {form.city} · Cash on delivery
          </p>

          <Link
            to="/products"
            className="mt-6 inline-flex rounded-full bg-violet-600 px-7 py-3 font-bold text-white"
          >
            Continue shopping
          </Link>
        </div>
      </main>
    );
  }

  const field = (label, name, placeholder, type = "text") => (
    <label className="block">
      <span className="mb-2 block text-sm font-bold">{label}</span>

      <input
        name={name}
        type={type}
        value={form[name]}
        onChange={update}
        placeholder={placeholder}
        disabled={loading}
        className={`w-full rounded-xl border bg-white px-4 py-3 outline-none focus:border-violet-400 focus:ring-4 focus:ring-violet-100 ${
          errors[name] ? "border-rose-400" : "border-slate-200"
        }`}
      />

      {errors[name] && <small className="text-rose-500">{errors[name]}</small>}
    </label>
  );

  return (
    <main className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
      <h1 className="font-[Outfit] text-4xl font-extrabold">Checkout</h1>

      <p className="mt-2 text-sm text-slate-500">
        Enter your delivery details and choose your payment method.
      </p>

      <form
        onSubmit={submit}
        className="mt-8 grid gap-8 lg:grid-cols-[1fr_380px]"
      >
        <section className="rounded-3xl bg-white p-6 shadow-sm ring-1 ring-slate-100 sm:p-8">
          <h2 className="font-[Outfit] text-xl font-extrabold">
            Delivery information
          </h2>

          <div className="mt-6 grid gap-5 sm:grid-cols-2">
            {field("Full name", "name", "Your name")}

            {field("Email address", "email", "you@example.com", "email")}

            {field("Phone number", "phone", "98XXXXXXXX")}

            {field("City", "city", "Kathmandu")}

            {field("District", "district", "Kathmandu")}
          </div>

          <div className="mt-5">
            {field("Delivery address", "address", "Street, area, landmark")}
          </div>

          <h2 className="mt-9 font-[Outfit] text-xl font-extrabold">
            Payment method
          </h2>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {/* eSewa */}
            <label className="flex cursor-pointer items-center gap-3 rounded-2xl border p-4">
              <input
                type="radio"
                name="payment"
                value="esewa"
                checked={form.payment === "esewa"}
                onChange={update}
                disabled={loading}
              />
              <img src="/images/esewa-seeklogo.svg" alt="eSewa" className="h-8 w-auto object-contain" />
            </label>

            {/* Khalti */}
            <label className="flex cursor-pointer items-center gap-3 rounded-2xl border p-4">
              <input
                type="radio"
                name="payment"
                value="khalti"
                checked={form.payment === "khalti"}
                onChange={update}
                disabled={loading}
              />
              <img src="images/khalti-seeklogo.svg" alt="Khalti" className="h-8 w-auto object-contain" />
            </label>

            {/* Cash on Delivery */}
            <label className="flex cursor-pointer items-center gap-3 rounded-2xl border p-4">
              <input
                type="radio"
                name="payment"
                value="cod"
                checked={form.payment === "cod"}
                onChange={update}
                disabled={loading}
              />
              <span className="text-sm font-bold">Cash on delivery (demo)</span>
            </label>
          </div>

          {form.payment === "esewa" && (
            <p className="mt-4 rounded-xl bg-green-50 p-3 text-sm text-green-700">
              You'll be redirected to the eSewa sandbox to complete your test
              payment.
            </p>
          )}

          {form.payment === "khalti" && (
            <p className="mt-4 rounded-xl bg-purple-50 p-3 text-sm text-purple-700">
              You'll be redirected to Khalti Sandbox to complete your test
              payment.
            </p>
          )}

          <p className="mt-3 text-center text-xs text-slate-400">
            {form.payment === "cod"
              ? "Cash on Delivery is currently a frontend demo."
              : "Sandbox testing only. No real money is charged."}
          </p>

          {submitError && (
            <p className="mt-5 rounded-xl bg-rose-50 p-4 text-sm text-rose-600">
              {submitError}
            </p>
          )}
        </section>

        <aside className="h-fit rounded-3xl bg-white p-6 shadow-sm ring-1 ring-slate-100">
          <h2 className="font-[Outfit] text-xl font-extrabold">Your order</h2>

          <div className="mt-5 space-y-4">
            {items.map((item) => (
              <div key={item.id} className="flex items-center gap-3">
                <img
                  src={item.image}
                  alt={item.name}
                  className="h-14 w-14 rounded-xl object-cover"
                />

                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold">{item.name}</p>

                  <p className="text-xs text-slate-400">Qty: {item.quantity}</p>
                </div>

                <b className="text-sm">{money(item.price * item.quantity)}</b>
              </div>
            ))}
          </div>

          <div className="mt-5 space-y-3 border-t border-dashed pt-5 text-sm">
            <div className="flex justify-between">
              <span>Subtotal</span>
              <b>{money(total)}</b>
            </div>

            <div className="flex justify-between">
              <span>Delivery</span>
              <b>{delivery ? money(delivery) : "FREE"}</b>
            </div>

            <div className="flex justify-between border-t pt-4 text-base font-extrabold">
              <span>Total</span>
              <span>{money(grandTotal)}</span>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="mt-6 flex w-full items-center justify-center gap-2 rounded-full bg-orange-400 px-6 py-4 font-extrabold text-violet-950 hover:bg-orange-300 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading ? (
              <>
                <LoaderCircle size={18} className="animate-spin" />
                Preparing payment...
              </>
            ) : (
              <>
                <LockKeyhole size={17} />
                {form.payment === "esewa"
                  ? "Pay with eSewa"
                  : form.payment === "khalti"
                    ? "Test Khalti Payment"
                    : "Place demo order"}
              </>
            )}
          </button>

          <p className="mt-3 text-center text-xs text-slate-400">
            {form.payment === "esewa"
              ? "Sandbox testing only. No real money is charged."
              : "Cash on Delivery is currently a frontend demo."}
          </p>
        </aside>
      </form>
    </main>
  );
}
