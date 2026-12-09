import {
  CUSTOMER_REQUEST_API,
  appointmentError,
  normalizePhone,
  type RequestPolicy,
} from "../config/customer-requests";

type PublicPolicy = RequestPolicy & { ok: boolean; today: string };
const readyForms = new WeakSet<HTMLFormElement>();
let policyRequest: Promise<PublicPolicy> | undefined;
function getPolicy(refresh = false): Promise<PublicPolicy> {
  if (!policyRequest || refresh) {
    policyRequest = fetch(CUSTOMER_REQUEST_API, {
      cache: "no-store",
      credentials: "same-origin",
      signal: AbortSignal.timeout(10_000),
    }).then(async (response) => {
      if (!response.ok) throw new Error("unavailable");
      const value = (await response.json()) as PublicPolicy;
      if (
        !value.ok ||
        typeof value.today !== "string" ||
        !Array.isArray(value.closedDates)
      )
        throw new Error("unavailable");
      return value;
    });
  }
  return policyRequest;
}

export function initCustomerForms() {
  document
    .querySelectorAll<HTMLFormElement>("form[data-vq-form]")
    .forEach((form) => {
      if (readyForms.has(form)) return;
      readyForms.add(form);
      const button = form.querySelector<HTMLButtonElement>(
        'button[type="submit"]',
      );
      const status = form.querySelector<HTMLElement>("[data-form-status]");
      const phone = form.querySelector<HTMLInputElement>('input[name="phone"]');
      const date = form.querySelector<HTMLInputElement>('input[name="date"]');
      if (!button || !status) return;
      const originalLabel = button.textContent || "Gửi yêu cầu";
      let busy = false;
      let policy: PublicPolicy | undefined;
      // Only keep a key and the submitted data in this form's memory; never store PII in localStorage.
      let previousPayload = "";
      let requestKey = "";
      let completed = false;
      const show = (message: string, kind: "success" | "error" | "pending") => {
        status.hidden = false;
        status.dataset.kind = kind;
        status.textContent = message;
      };
      const isReady = (p: PublicPolicy) =>
        p.enabled && (!date || (!!p.validThrough && p.validThrough >= p.today));
      const setupPolicy = (value: PublicPolicy) => {
        policy = value;
        if (date) {
          date.min = value.today;
          date.max = value.validThrough ?? value.today;
        }
        if (!isReady(value)) {
          button.disabled = true;
          show(
            "Hệ thống tiếp nhận chưa sẵn sàng. Vui lòng liên hệ trực tiếp với Vinh Quang.",
            "error",
          );
        } else {
          button.disabled = false;
          status.hidden = true;
        }
      };
      button.disabled = true;
      show("Đang kiểm tra hệ thống tiếp nhận…", "pending");
      getPolicy(true)
        .then(setupPolicy)
        .catch(() =>
          show(
            "Không kết nối được hệ thống. Vui lòng tải lại trang hoặc gọi xưởng.",
            "error",
          ),
        );
      phone?.addEventListener("input", () => phone.setCustomValidity(""));
      date?.addEventListener("input", () => date.setCustomValidity(""));
      date?.addEventListener("change", () => {
        date.setCustomValidity(
          policy && date.value
            ? (appointmentError(date.value, policy, policy.today) ?? "")
            : "",
        );
        if (date.value && !date.checkValidity()) date.reportValidity();
      });
      form.addEventListener("input", () => {
        if (!busy && !completed && policy && isReady(policy))
          status.hidden = true;
      });
      form.addEventListener("submit", async (event) => {
        event.preventDefault();
        if (busy || completed || !policy || !isReady(policy)) return;
        phone?.setCustomValidity("");
        date?.setCustomValidity("");
        if (phone && phone.value) {
          try {
            normalizePhone(phone.value);
          } catch {
            phone.setCustomValidity(
              "Vui lòng nhập số điện thoại Việt Nam hợp lệ.",
            );
          }
        }
        if (date && date.value)
          date.setCustomValidity(
            appointmentError(date.value, policy, policy.today) ?? "",
          );
        if (!form.reportValidity()) return;
        const data = Object.fromEntries(new FormData(form));
        const body = {
          ...data,
          kind: form.dataset.formKind,
          website: data.website ?? "",
        };
        const serialized = JSON.stringify(body);
        if (serialized !== previousPayload || !requestKey) {
          requestKey = crypto.randomUUID();
          previousPayload = serialized;
        }
        busy = true;
        button.disabled = true;
        button.textContent = "Đang gửi…";
        form.setAttribute("aria-busy", "true");
        show("Đang gửi yêu cầu. Vui lòng không đóng trang.", "pending");
        try {
          const response = await fetch(CUSTOMER_REQUEST_API, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ ...body, requestKey }),
            credentials: "same-origin",
            cache: "no-store",
            signal: AbortSignal.timeout(20_000),
          });
          const result = (await response.json()) as {
            ok?: boolean;
            message?: string;
            receipt?: string;
          };
          if (
            response.ok &&
            result.ok === true &&
            typeof result.receipt === "string" &&
            /^[0-9a-f-]{36}$/i.test(result.receipt)
          ) {
            completed = true;
            form.reset();
            previousPayload = "";
            requestKey = "";
            show(
              `Đã tiếp nhận yêu cầu. Mã tiếp nhận: ${result.receipt}. Nhân viên Vinh Quang sẽ liên hệ lại. Đây không phải xác nhận lịch hẹn.`,
              "success",
            );
            // Keep this success state visible and avoid resubmitting the same form.
            form
              .querySelectorAll("input,select,textarea")
              .forEach((control) => {
                if (
                  control instanceof HTMLInputElement ||
                  control instanceof HTMLSelectElement ||
                  control instanceof HTMLTextAreaElement
                ) {
                  control.disabled = true;
                }
              });
          } else {
            if (response.status === 409) {
              requestKey = "";
              previousPayload = "";
            }
            show(
              result.message ||
                "Chưa gửi được yêu cầu. Vui lòng thử lại hoặc liên hệ xưởng.",
              "error",
            );
          }
        } catch {
          // Preserve the original key if the network failed after a successful server write.
          show(
            "Chưa nhận được xác nhận từ máy chủ. Hãy thử lại với nội dung không đổi để tránh gửi trùng, hoặc gọi xưởng.",
            "error",
          );
        } finally {
          busy = false;
          button.disabled = completed;
          button.textContent = completed ? "Đã tiếp nhận" : originalLabel;
          form.removeAttribute("aria-busy");
        }
      });
    });
}
