import { dismissDeviceError, toggleCam, toggleMic, useVoiceStore, type AvDevice, type DeviceReason } from "../av/voice";

const NAME: Record<AvDevice, string> = { mic: "microphone", cam: "camera" };

type Browser = "chromium" | "firefox" | "safari";
function detectBrowser(): Browser {
  const ua = navigator.userAgent;
  if (/firefox/i.test(ua)) return "firefox";
  if (/safari/i.test(ua) && !/chrome|chromium|edg/i.test(ua)) return "safari";
  return "chromium";
}
const isMac = /mac/i.test(navigator.platform || navigator.userAgent);

/** Step-by-step instructions for allowing the device again, per browser. */
function allowSteps(device: AvDevice): string[] {
  const n = NAME[device];
  switch (detectBrowser()) {
    case "firefox":
      return [`Click the crossed-out ${device === "mic" ? "🎙️" : "📷"} icon on the left of the address bar`, `Remove the "Blocked" ${n} permission`, "Reload the page and press the button again"];
    case "safari":
      return ["Menu bar: Safari → Settings → Websites", `Pick "${device === "mic" ? "Microphone" : "Camera"}" on the left and set this website to "Allow"`, "Reload the page and press the button again"];
    default:
      return ["Click the 🔒 (site information) icon on the left of the address bar", `Set "${device === "mic" ? "Microphone" : "Camera"}" to "Allow"`, "Reload when the page asks, then press the button again"];
  }
}

function systemSteps(device: AvDevice): string[] {
  const n = NAME[device];
  return isMac
    ? [`Open System Settings → Privacy & Security → ${device === "mic" ? "Microphone" : "Camera"}`, "Turn on the switch next to your browser", "Quit the browser completely and open it again"]
    : [`Open Windows Settings → Privacy & security → ${device === "mic" ? "Microphone" : "Camera"}`, `Turn on "${n} access", "Let apps access your ${n}" and "Let desktop apps access your ${n}"`, "Quit the browser completely and open it again"];
}

const TITLE: Record<DeviceReason, (n: string) => string> = {
  denied: (n) => `The browser blocked the ${n}`,
  system: (n) => `Your computer doesn't let the browser use the ${n}`,
  notFound: (n) => `No ${n} found`,
  inUse: (n) => `The ${n} is being used by another app`,
  insecure: (n) => `This address can't use the ${n}`,
  other: (n) => `Couldn't start the ${n}`,
};

function body(device: AvDevice, reason: DeviceReason): { steps?: string[]; text?: string } {
  const n = NAME[device];
  switch (reason) {
    case "denied":
      return { steps: allowSteps(device) };
    case "system":
      return { steps: systemSteps(device) };
    case "notFound":
      return { text: `Make sure the ${n} is connected (unplug and replug an external one), then try again.` };
    case "inUse":
      return { text: `Close the app that is using the ${n} (for example Zoom, Teams, Discord or another browser tab), then try again.` };
    case "insecure":
      return { text: `Browsers only allow the ${n} on https:// or localhost addresses. Please use the https link from the organizers.` };
    default:
      return { text: `Reload the page and try again. If it still fails, try another browser (Chrome, Edge, Firefox or Safari).` };
  }
}

/** Help card when the microphone or camera can't be started; the rest of the game keeps working. */
export function DeviceHelp() {
  const problem = useVoiceStore((s) => s.deviceError);
  if (!problem) return null;
  const { device, reason } = problem;
  const { steps, text } = body(device, reason);
  const retry = device === "mic" ? toggleMic : toggleCam;
  return (
    <div className="device-help" role="alert">
      <div className="device-help-title">⚠️ {TITLE[reason](NAME[device])}</div>
      {steps && (
        <ol>
          {steps.map((s, i) => (
            <li key={i}>{s}</li>
          ))}
        </ol>
      )}
      {text && <p>{text}</p>}
      <p className="device-help-note">You can keep exploring without a {NAME[device]}: others still see your character, and you can still hear them.</p>
      <div className="device-help-actions">
        {reason !== "insecure" && (
          <button
            className="primary"
            onClick={() => {
              dismissDeviceError();
              void retry();
            }}
          >
            Try again
          </button>
        )}
        {(reason === "denied" || reason === "system") && <button onClick={() => location.reload()}>Reload page</button>}
        <button onClick={dismissDeviceError}>Got it</button>
      </div>
    </div>
  );
}
