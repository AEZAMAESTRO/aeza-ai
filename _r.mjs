const b = await fetch("http://localhost:3000/api/keys/balance", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: "AEZA-WCC7-KRG9" }) });
console.log("key survives restart:", b.status, (await b.json()).balanceLabel);
