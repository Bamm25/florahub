"use client";

import { useState, useEffect } from "react";
import { usePathname } from "next/navigation";
import { Star, AlertCircle } from "lucide-react";
import { createProductReview, checkProductPurchase, type CheckPurchaseStatus } from "@/lib/api/products";
import { useSession } from "next-auth/react";
import Link from "next/link";

// Props interface untuk komponen form review produk
interface ReviewFormProps {
  productId: string;
  onReviewSubmitted: () => void;
}

// Form untuk tulis review produk dengan rating dan comment validation
export default function ReviewForm({
  productId,
  onReviewSubmitted,
}: ReviewFormProps) {
  const pathname = usePathname();
  const { data: session, status } = useSession();
  const userRole = session?.user?.role;
  const [purchaseStatus, setPurchaseStatus] = useState<CheckPurchaseStatus | null>(null);
  const [isCheckingPurchase, setIsCheckingPurchase] = useState(false);
  const [checkError, setCheckError] = useState<string | null>(null);
  const [checkAttempt, setCheckAttempt] = useState(0);
  const [rating, setRating] = useState(5);
  const [hoveredRating, setHoveredRating] = useState(0);
  const [comment, setComment] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});

  // Check apakah user sudah beli produk ini setelah login sebagai customer
  useEffect(() => {
    if (status !== "authenticated" || (userRole && userRole !== "CUSTOMER")) {
      return;
    }

    const controller = new AbortController();

    async function check() {
      try {
        setIsCheckingPurchase(true);
        setCheckError(null);
        const data = await checkProductPurchase(productId, controller.signal);
        if (!controller.signal.aborted) {
          setPurchaseStatus(data);
        }
      } catch (error) {
        if (
          controller.signal.aborted ||
          (error instanceof Error && error.name === "AbortError")
        ) {
          return;
        }
        setPurchaseStatus(null);
        setCheckError(
          error instanceof Error && error.message
            ? error.message
            : "Gagal memeriksa status pembelian. Silakan coba lagi.",
        );
      } finally {
        if (!controller.signal.aborted) {
          setIsCheckingPurchase(false);
        }
      }
    }

    void check();

    return () => {
      controller.abort();
    };
  }, [status, userRole, productId, checkAttempt]);

  if (status === "unauthenticated") {
    const loginHref =
      pathname && pathname.startsWith("/") && !pathname.startsWith("/auth")
        ? `/auth/login?callbackUrl=${encodeURIComponent(`${pathname}#ulasan`)}`
        : "/auth/login";
    return (
      <div className="rounded-2xl border border-border bg-card p-6 text-center">
        <p className="text-sm text-muted-foreground">
          <Link
            href={loginHref}
            className="font-semibold text-primary underline-offset-4 hover:underline"
          >
            Masuk
          </Link>{" "}
          untuk menulis ulasan.
        </p>
      </div>
    );
  }

  if (userRole && userRole !== "CUSTOMER") {
    return null;
  }

  if (status === "loading" || isCheckingPurchase) {
    return (
      <div className="rounded-2xl border border-border bg-card p-6 text-center" role="status">
        <p className="text-sm text-muted-foreground">Memeriksa status pesanan...</p>
      </div>
    );
  }

  if (checkError) {
    return (
      <div
        role="alert"
        className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-error/30 bg-error/10 p-4 text-sm text-error sm:p-5"
      >
        <div className="flex min-w-0 flex-1 items-start gap-2.5">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p className="min-w-0 break-words font-medium">{checkError}</p>
        </div>
        <button
          type="button"
          onClick={() => setCheckAttempt((prev) => prev + 1)}
          className="inline-flex min-h-10 shrink-0 items-center rounded-xl border border-error/30 bg-card px-3.5 text-xs font-semibold text-foreground transition-colors hover:border-foreground/40"
        >
          Coba Lagi
        </button>
      </div>
    );
  }

  if (!purchaseStatus) {
    return null;
  }

  if (!purchaseStatus.canReview) {
    return (
      <div className="rounded-2xl border border-border bg-card p-5">
        <p className="text-sm font-semibold text-foreground">
          {purchaseStatus.status === "PENDING"
            ? "Pesanan dalam proses"
            : "Belum bisa menulis ulasan"}
        </p>
        <p className="mt-1 text-sm text-muted-foreground">
          {purchaseStatus.message}
        </p>
      </div>
    );
  }

  // Validate rating dan comment sebelum submit
  const validateForm = (): boolean => {
    const errors: Record<string, string> = {};

    // Rating validation
    if (!rating || rating === 0) {
      errors.rating = "Silakan pilih rating bintang terlebih dahulu";
    } else if (isNaN(Number(rating))) {
      errors.rating = "Rating tidak valid";
    } else if (rating < 1 || rating > 5) {
      errors.rating = "Rating harus antara 1-5 bintang";
    }

    // Comment validation
    if (!comment.trim()) {
      errors.comment = "Ulasan tidak boleh kosong";
    } else if (comment.trim().length < 10) {
      errors.comment = "Ulasan minimal 10 karakter";
    } else if (comment.trim().length > 500) {
      errors.comment = "Ulasan maksimal 500 karakter";
    }

    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  };

  // Submit review ke API setelah validate form
  const handleSubmit = async (e: React.SyntheticEvent) => {
    e.preventDefault();

    if (!validateForm()) {
      return;
    }

    try {
      setIsSubmitting(true);
      setErrorMessage(null);
      setFormErrors({});
      await createProductReview(productId, {
        rating,
        comment: comment.trim(),
      });

      setSuccessMessage("Ulasan berhasil dikirim.");
      setComment("");
      setRating(5);
      onReviewSubmitted();
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "Gagal mengirim ulasan",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const characterCount = comment.trim().length;
  const maxCharacters = 500;

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-2xl border border-border bg-card p-4 sm:p-7"
    >
      <div className="border-b border-border pb-4">
        <h3 className="text-xl font-bold tracking-tight text-foreground">
          Tulis Ulasan
        </h3>
      </div>

      <div aria-live="polite" className="mt-4">
        {errorMessage && (
          <div className="mb-4 flex items-center gap-2 rounded-xl border border-error/30 bg-error/10 p-4 text-sm text-error">
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errorMessage}</span>
          </div>
        )}

        {successMessage && (
          <div className="mb-4 rounded-xl border border-success/30 bg-success/10 p-4 text-sm font-medium text-foreground">
            {successMessage}
          </div>
        )}
      </div>

      {/* Star Selector */}
      <div className="mt-5">
        <label className="block text-sm font-medium text-foreground">
          Rating
        </label>
        <div className="mt-2 flex flex-wrap items-center gap-1 sm:gap-1.5">
          {[1, 2, 3, 4, 5].map((star) => (
            <button
              key={star}
              type="button"
              onClick={() => {
                setRating(star);
                setFormErrors({ ...formErrors, rating: "" });
              }}
              onMouseEnter={() => setHoveredRating(star)}
              onMouseLeave={() => setHoveredRating(0)}
              className="flex h-10 w-10 items-center justify-center rounded-xl transition-colors hover:bg-muted sm:h-11 sm:w-11"
              aria-label={`Beri rating ${star} bintang`}
            >
              <Star
                className={`h-6 w-6 transition-colors ${
                  star <= (hoveredRating || rating)
                    ? "fill-warning text-warning"
                    : "text-muted-foreground/30"
                }`}
                aria-hidden="true"
              />
            </button>
          ))}
          <span className="ml-1.5 text-sm font-semibold tabular-nums text-foreground sm:ml-2">
            {hoveredRating || rating}/5
          </span>
        </div>
        {formErrors.rating && (
          <p className="mt-1.5 text-xs text-error">{formErrors.rating}</p>
        )}
      </div>

      {/* Comment */}
      <div className="mt-5">
        <label htmlFor="review-comment" className="block text-sm font-medium text-foreground">
          Ulasan
        </label>
        <textarea
          id="review-comment"
          value={comment}
          onChange={(e) => {
            setComment(e.target.value);
            setFormErrors({ ...formErrors, comment: "" });
          }}
          placeholder="Tulis kesan Anda tentang kualitas dan kerapian bunga..."
          className="input-field mt-2"
        />
        <div className="mt-1.5 flex items-center justify-between text-xs">
          <div>
            {formErrors.comment && (
              <p className="text-error">{formErrors.comment}</p>
            )}
          </div>
          <p className={`tabular-nums ${characterCount > maxCharacters ? "text-error" : "text-muted-foreground"}`}>
            {characterCount}/{maxCharacters}
          </p>
        </div>
      </div>

      <div className="mt-6 flex justify-end">
        <button
          type="submit"
          disabled={isSubmitting}
          className="btn-primary w-full sm:w-auto sm:min-w-[180px] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isSubmitting ? "Mengirim..." : "Kirim Ulasan"}
        </button>
      </div>
    </form>
  );
}
