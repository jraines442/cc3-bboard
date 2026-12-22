import { BidCutoffCountdown } from "./components/BidCutoffCountdown.js";
import { MultipartUploadWidget } from "./components/MultipartUploadWidget.js";

export function App() {
  const parameters = new URLSearchParams(window.location.search);
  const solicitationId = parameters.get("solicitationId");
  const dueDate = parameters.get("dueDate");
  const authToken = sessionStorage.getItem("accessToken");

  if (!solicitationId || !dueDate || !authToken) {
    return (
      <main>
        <h1>Bid submission</h1>
        <p>
          Open this page with solicitationId and dueDate query parameters while
          signed in to upload a bid package.
        </p>
      </main>
    );
  }

  return (
    <main>
      <h1>Submit bid package</h1>
      <BidCutoffCountdown dueDate={dueDate} />
      <MultipartUploadWidget
        solicitationId={solicitationId}
        authToken={authToken}
      />
    </main>
  );
}
