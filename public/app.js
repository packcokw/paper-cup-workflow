async function fetchJSON(url, opts={}){
  const res = await fetch(url, Object.assign({headers:{'Content-Type':'application/json'}}, opts));
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}

const ordersTblBody = document.querySelector('#ordersTbl tbody');
const logsTblBody = document.querySelector('#logsTbl tbody');
const stagesDiv = document.querySelector('#stages');
let currentOrderId = null;

async function loadOrders(){
  const orders = await fetchJSON('/api/orders');
  ordersTblBody.innerHTML = '';
  for (const o of orders){
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${o.id}</td>
      <td>${o.so_number}</td>
      <td>${o.product_name}</td>
      <td>${o.quantity}</td>
      <td>${o.current_stage || 'Done'}</td>
      <td>
        <button class="secondary" data-id="${o.id}">Open</button>
      </td>
    `;
    ordersTblBody.appendChild(tr);
  }
  document.querySelectorAll('button.secondary[data-id]').forEach(btn=>{
    btn.addEventListener('click', ()=> openOrder(btn.dataset.id));
  });
}

async function openOrder(orderId){
  currentOrderId = orderId;
  // Load stages
  const stages = await fetchJSON(`/api/stages/${orderId}`);
  stagesDiv.innerHTML = '';
  const head = document.createElement('div');
  head.className = 'head';
  head.textContent = `Order #${orderId} — Stages`;
  stagesDiv.appendChild(head);

  stages.forEach(s=>{
    const row = document.createElement('div');
    row.className = 'stage-row';
    row.innerHTML = `
      <div><strong>${s.stage}</strong> — 
        <span class="stage ${s.status.replace(' ','\\ ')}">${s.status}</span>
        ${s.patch_id ? ` | Patch: <code>${s.patch_id}</code>` : ''}
        ${s.generated_by ? ` | By: <small>${s.generated_by}</small>` : ''}
      </div>
      <div class="actions">
        <button data-act="patch" data-stage="${s.stage}">Generate Patch</button>
        <button data-act="status" data-stage="${s.stage}" data-status="In Progress">In Progress</button>
        <button data-act="status" data-stage="${s.stage}" data-status="Done">Done</button>
      </div>
    `;
    stagesDiv.appendChild(row);
  });

  const move = document.createElement('div');
  move.style.marginTop = '8px';
  move.innerHTML = `<button id="moveNext" class="secondary">Move To Next Stage</button>`;
  stagesDiv.appendChild(move);
  document.querySelector('#moveNext').addEventListener('click', moveNext);

  // Load logs
  loadLogs(orderId);

  // Wire buttons
  document.querySelectorAll('#stages [data-act]').forEach(btn=>{
    btn.addEventListener('click', async ()=>{
      const act = btn.dataset.act;
      const stage = btn.dataset.stage;
      try {
        if (act === 'patch'){
          await fetchJSON(`/api/stages/${orderId}/${encodeURIComponent(stage)}`, {
            method:'PATCH',
            body: JSON.stringify({ action: 'patch', user_email: 'operator@example.com' })
          });
        } else if (act === 'status'){
          await fetchJSON(`/api/stages/${orderId}/${encodeURIComponent(stage)}`, {
            method:'PATCH',
            body: JSON.stringify({ action: 'status', status: btn.dataset.status, user_email: 'operator@example.com' })
          });
        }
        openOrder(orderId);
        loadOrders();
      } catch (e) {
        alert('Error: ' + e.message);
      }
    });
  });
}

async function moveNext(){
  if (!currentOrderId) return;
  try {
    const res = await fetchJSON(`/api/moveNext/${currentOrderId}`, { method:'POST' });
    alert(res.msg || 'Moved');
    openOrder(currentOrderId);
    loadOrders();
  } catch (e) {
    alert('Error: ' + e.message);
  }
}

async function loadLogs(orderId){
  const rows = await fetchJSON(`/api/logs/${orderId}`);
  logsTblBody.innerHTML = '';
  for (const r of rows){
    const tr = document.createElement('tr');
    tr.innerHTML = `<td>${r.timestamp}</td><td>${r.stage}</td><td>${r.action}</td><td>${r.result}</td><td>${r.user_email}</td>`;
    logsTblBody.appendChild(tr);
  }
}

document.querySelector('#orderForm').addEventListener('submit', async (e)=>{
  e.preventDefault();
  const fd = new FormData(e.target);
  const payload = Object.fromEntries(fd.entries());
  payload.quantity = Number(payload.quantity);
  try {
    const res = await fetchJSON('/api/orders', { method:'POST', body: JSON.stringify(payload) });
    await loadOrders();
    await openOrder(res.id);
    e.target.reset();
  } catch (e) {
    alert('Create failed: ' + e.message);
  }
});

// init
loadOrders();
