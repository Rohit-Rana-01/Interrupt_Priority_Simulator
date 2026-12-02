const $ = (id) => document.getElementById(id);
let requests = [];
let historyItems = [];
let nextId = 1;
let busy = false;
let stepTimer = null;

const sourceDefaults = {
  "Timer": {priority: 1, description: "Periodic timer tick"},
  "Keyboard": {priority: 2, description: "Key input received"},
  "Disk / I/O": {priority: 3, description: "I/O operation completed"},
  "Software": {priority: 2, description: "Program-defined service request"}
};

function addRequest(name, priority) {
  requests.push({id: nextId++, name, priority: Number(priority), enabled: true, state: "Pending"});
  render();
  toast(`${name} interrupt added to pending queue.`);
}
function render() {
  const pending = requests.filter(r => r.state !== "Completed").length;
  const serviced = requests.filter(r => r.state === "Completed").length;
  $("pendingCount").textContent = pending;
  $("servicedCount").textContent = serviced;
  $("queueCount").textContent = `${pending} REQUEST${pending === 1 ? "" : "S"}`;
  $("historyCount").textContent = `${historyItems.length} EVENT${historyItems.length === 1 ? "" : "S"}`;
  $("requestRows").innerHTML = "";
  const active = requests.filter(r => r.state !== "Completed");
  if (!active.length) {
    $("requestRows").innerHTML = '<tr class="empty-row"><td colspan="5">No pending requests. Add a request to continue.</td></tr>';
  } else {
    active.forEach(r => {
      const tr = document.createElement("tr");
      tr.innerHTML = `<td>${escapeHtml(r.name)}</td>
        <td><span class="priority-badge priority-${r.priority}">P${r.priority} · ${["","HIGH","MEDIUM","LOW"][r.priority]}</span></td>
        <td><span class="state-badge">${r.state}</span></td>
        <td><input class="toggle" type="checkbox" aria-label="Enable ${escapeHtml(r.name)}" ${r.enabled ? "checked" : ""} ${busy ? "disabled" : ""}></td>
        <td><button class="remove" ${busy ? "disabled" : ""}>Remove</button></td>`;
      tr.querySelector("input").addEventListener("change", e => {r.enabled = e.target.checked; render();});
      tr.querySelector("button").addEventListener("click", () => {requests = requests.filter(x => x.id !== r.id); render(); toast("Request removed.");});
      $("requestRows").appendChild(tr);
    });
  }
  $("serviceBtn").disabled = busy || !active.some(r => r.enabled);
  $("runBtn").disabled = busy || !active.some(r => r.enabled);
  $("serviceBtn").style.opacity = $("serviceBtn").disabled ? ".5" : "1";
  $("runBtn").style.opacity = $("runBtn").disabled ? ".5" : "1";
  $("history").innerHTML = historyItems.length ? historyItems.map(item => `<li><strong>${escapeHtml(item.title)}</strong><br>${escapeHtml(item.detail)}</li>`).join("") : '<li class="history-empty">Execution events will appear here.</li>';
}
function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
}
function toast(message) {
  $("toast").textContent = message; $("toast").classList.add("show");
  clearTimeout(toast.timer); toast.timer = setTimeout(() => $("toast").classList.remove("show"), 2200);
}
function log(title, detail) { historyItems.unshift({title, detail}); render(); }
function setFlow(step) {
  document.querySelectorAll(".flow-step").forEach((el, i) => {
    el.classList.toggle("active", i === step);
    el.classList.toggle("done", i < step);
  });
  $("stepCounter").textContent = step === 0 ? "READY" : `STEP ${step + 1} / 5`;
}
function setCpu(status, sub, current = "—") {
  $("cpuStatus").textContent = status;
  $("cpuStatus").className = "status-value " + (status === "RUNNING" ? "running" : "busy");
  $("cpuSub").textContent = sub;
  $("currentISR").textContent = current;
  $("screenState").textContent = status;
  $("screenTask").textContent = current === "—" ? "Main program" : `ISR: ${current}`;
  $("screenTime").textContent = status === "RUNNING" ? "READY" : "SERVICING";
}
function setNote(message) { $("executionNote").innerHTML = `<span class="note-icon">ⓘ</span><span>${message}</span>`; }

function serviceOne() {
  if (busy) return;
  const eligible = requests.filter(r => r.state !== "Completed" && r.enabled);
  if (!eligible.length) {
    const pendingDisabled = requests.some(r => r.state !== "Completed");
    setCpu("RUNNING", "Main program is executing");
    setFlow(0);
    setNote(pendingDisabled ? "No eligible requests. Enable a pending request to allow the CPU to service it." : "No pending interrupts. The CPU continues the main program.");
    toast(pendingDisabled ? "All pending requests are disabled." : "No pending interrupts.");
    return;
  }
  eligible.sort((a,b) => a.priority - b.priority || a.id - b.id);
  const selected = eligible[0];
  busy = true; render();
  const steps = [
    {flow:1, status:"INTERRUPT", sub:"Request recognized", note:`CPU recognizes the pending <b>${escapeHtml(selected.name)}</b> interrupt and checks its priority and eligibility.`, delay:650},
    {flow:2, status:"SAVING", sub:"Context is being preserved", note:"The CPU saves the current execution context, such as the program counter, registers and status information.", delay:850},
    {flow:3, status:"SERVICING", sub:`Executing ${escapeHtml(selected.name)} ISR`, note:`The CPU executes the interrupt service routine (ISR) for <b>${escapeHtml(selected.name)}</b>.`, delay:950},
    {flow:4, status:"RESTORING", sub:"Restoring previous context", note:"The saved CPU context is restored so that the interrupted program can continue.", delay:750}
  ];
  setCpu("INTERRUPT", "Request recognized", selected.name);
  log("Request selected", `${selected.name} selected with priority ${selected.priority}.`);
  let i = 0;
  function next() {
    if (i >= steps.length) {
      selected.state = "Completed";
      log("ISR completed", `${selected.name} serviced. CPU returned to the main program.`);
      setCpu("RUNNING", "Main program resumed");
      setFlow(0);
      setNote(`<b>${escapeHtml(selected.name)}</b> has been serviced. CPU context restored; main program resumed.`);
      $("stepCounter").textContent = "COMPLETED";
      busy = false; render();
      if (autoRun) {
        const more = requests.some(r => r.state !== "Completed" && r.enabled);
        if (more) setTimeout(serviceOne, 450);
        else { autoRun = false; toast("All eligible interrupts have been serviced."); }
      }
      return;
    }
    const s = steps[i++];
    setFlow(s.flow); setCpu(s.status, s.sub, selected.name); setNote(s.note);
    stepTimer = setTimeout(next, s.delay);
  }
  next();
}
let autoRun = false;
$("addBtn").addEventListener("click", () => addRequest($("source").value, $("priority").value));
$("source").addEventListener("change", () => {
  const d = sourceDefaults[$("source").value];
  $("priority").value = d.priority;
});
$("serviceBtn").addEventListener("click", () => {autoRun = false; serviceOne();});
$("runBtn").addEventListener("click", () => {
  if (busy) return;
  autoRun = true;
  serviceOne();
});
$("resetBtn").addEventListener("click", () => {
  clearTimeout(stepTimer); autoRun = false; busy = false; requests = []; historyItems = []; nextId = 1;
  setCpu("RUNNING", "Main program is executing"); setFlow(0); $("stepCounter").textContent = "READY";
  setNote("Simulator reset. Add requests, then select <b>Service next</b> to see the CPU handling process.");
  render(); toast("Simulator has been reset.");
});

// Start with the three example requests from the project report.
addRequest("Timer", 1);
addRequest("Keyboard", 2);
addRequest("Disk / I/O", 3);
log("Simulator initialized", "Example scenario loaded: Timer (P1), Keyboard (P2), Disk / I/O (P3).");
setNote("Three example requests are loaded. Select <b>Service next interrupt</b> to observe priority-based handling, or choose <b>Run all</b>.");
