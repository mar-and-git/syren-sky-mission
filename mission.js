"use strict";

const gate = document.querySelector("#gate");
const status = document.querySelector("#status");
const retry = document.querySelector("#retry");
const progress = document.querySelector("#progress");
const counter = document.querySelector("#counter");
const bars = [...progress.querySelectorAll("i")];
const scenes = [...document.querySelectorAll("main .scene:not(.gate)")];
const photos = [document.querySelector("#photo-1"), document.querySelector("#photo-2")];
const encoder = new TextEncoder();
const fileLabels = ["photo-1", "photo-2"];

function decodeKey(fragment) {
  const encoded = fragment.slice(1);
  if (!/^[A-Za-z0-9_-]{43}$/.test(encoded)) return null;
  const binary = atob(encoded.replace(/-/g, "+").replace(/_/g, "/"));
  const canonical = btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
  return canonical === encoded ? Uint8Array.from(binary, char => char.charCodeAt(0)) : null;
}

function unpack(bundle) {
  const data = new Uint8Array(bundle);
  const header = new DataView(bundle);
  if (data.length < 12 || header.getUint32(0) !== 0x53595233) throw new Error();

  let offset = 12;
  const records = fileLabels.map((_, index) => {
    const size = header.getUint32(4 + index * 4);
    if (size <= 28 || offset + size > data.length) throw new Error();
    const record = data.subarray(offset, offset + size);
    offset += size;
    return record;
  });
  if (offset !== data.length) throw new Error();
  return records;
}

async function decryptAssets(keyBytes) {
  const key = await crypto.subtle.importKey("raw", keyBytes, "AES-GCM", false, ["decrypt"]);
  const response = await fetch("./mission.enc", { cache: "no-store", credentials: "omit", redirect: "error" });
  if (!response.ok) throw new Error();

  const records = unpack(await response.arrayBuffer());
  return Promise.all(records.map((record, index) =>
    crypto.subtle.decrypt({
      name: "AES-GCM",
      iv: record.subarray(0, 12),
      additionalData: encoder.encode("SYREN SKY MISSION v3/" + fileLabels[index])
    }, key, record.subarray(12))
  ));
}

function showScene(index) {
  for (const [position, scene] of scenes.entries()) {
    scene.hidden = position !== index;
    scene.classList.toggle("enter", position === index);
    bars[position].classList.toggle("complete", position <= index);
  }
  progress.hidden = false;
  counter.textContent = String(index + 1).padStart(2, "0") + " / 04";
  scenes[index].querySelector("h1, h2").focus({ preventScroll: true });
  window.scrollTo(0, 0);
}

async function openMission() {
  retry.hidden = true;
  const keyBytes = decodeKey(location.hash);
  if (!keyBytes) {
    status.textContent = "Otwórz misję przez pełny link z zaproszenia.";
    return;
  }
  if (!globalThis.crypto?.subtle) {
    keyBytes.fill(0);
    status.textContent = "Otwórz zaproszenie przez HTTPS w aktualnej przeglądarce.";
    return;
  }

  status.textContent = "Otwieram misję…";
  const urls = [];
  try {
    const assets = await decryptAssets(keyBytes);
    for (const bytes of assets) {
      urls.push(URL.createObjectURL(new Blob([bytes], { type: "image/jpeg" })));
    }
    await Promise.all(photos.map((image, index) => {
      image.src = urls[index];
      return image.decode();
    }));
    gate.hidden = true;
    showScene(0);
  } catch {
    for (const image of photos) image.removeAttribute("src");
    for (const url of urls) URL.revokeObjectURL(url);
    status.textContent = "Nie udało się otworzyć misji. Sprawdź pełny link i połączenie.";
    retry.hidden = false;
  } finally {
    keyBytes.fill(0);
  }
}

for (const button of document.querySelectorAll("[data-scene]")) {
  button.addEventListener("click", () => showScene(Number(button.dataset.scene)));
}
retry.addEventListener("click", openMission);
void openMission();
