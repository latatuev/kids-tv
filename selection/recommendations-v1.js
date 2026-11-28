/* Kids TV recommendation engine v1: PURE SHADOW/PREVIEW module.
   No network, UI, storage, authorizations, or side effects beyond export.
   Promotion to child shelves requires an individually certified release receipt.
*/
(function (root) {
  "use strict";

  const PROFILES = ["ilyusha", "sonya", "leva"];
  const DEFAULT_THRESHOLD = 8;

  function normalizedScore(media, profile) {
    const value = media?.meta?.child_scores?.[profile];
    if (value === null || value === undefined || value === "") return null;
    const n = Number(value);
    return Number.isFinite(n) && n >= 0 && n <= 10 ? n : null;
  }

  function mappedSource(media) {
    const s = media?.source || {};
    if (s.youtube && String(s.youtube.video_id || "").trim()) {
      return s.youtube.embed_allowed === false ? "embed_denied" : "youtube";
    }
    if (s.kinopub && String(s.kinopub.id || media.kinopub_id || "").trim()) {
      return "kinopub";
    }
    if (s.rutube && String(s.rutube.video_id || "").trim()) return "rutube";
    // A collection is not a single media stream: each child film/episode must pass.
    if (s.youtube_collection && String(s.youtube_collection.slug || "").trim()) return "container";
    return "unknown";
  }

  function suppressed(media) {
    const m = media?.meta || {};
    return media?.enabled === false ||
      String(media?.content_kind || "video") !== "video" ||
      String(m.publication_status || "") !== "published" ||
      String(m.lifecycle?.catalog_status || "") === "hidden" ||
      m.child_playback_ready === false ||
      m.manual_hide === true || m.manual_hidden === true ||
      m.manual_blocked === true || m.hide_from_children === true ||
      m.technical_test === true;
  }

  function releaseCertified(media, profile) {
    const m = media?.meta || {};
    const approval = m.child_release_v1 || {};
    // The release is a deliberate, independently auditable per-child decision.
    if (approval.approved !== true) return false;
    if (approval.children?.[profile] !== true) return false;
    if (approval.full_content_reviewed !== true) return false;
    if (approval.exact_media_verified !== true) return false;
    if (approval.full_playback_verified !== true) return false;
    if (!Array.isArray(approval.device_coverage) || !approval.device_coverage.includes("ipad") ||
      !approval.device_coverage.includes("xiaomi")) return false;
    if (String(m.lifecycle?.test_status || "") !== "passed") return false;
    // No permission is derived from an unverified text/score or preliminary warning.
    if (String(m.curation_confidence?.level || "").toLowerCase() === "low") return false;
    if (String(m.lifecycle?.evaluation_status || "") === "evaluated_preliminary") return false;
    return true;
  }

  function snapshot(input) {
    const {profile, media = [], collections = [], items = [], threshold = DEFAULT_THRESHOLD} = input || {};
    if (!PROFILES.includes(profile)) throw new Error("unknown_child_profile");
    if (!Array.isArray(media) || !Array.isArray(collections) || !Array.isArray(items))
      throw new Error("invalid_catalog_data");
    if (!Number.isFinite(threshold) || threshold < 0 || threshold > 10)
      throw new Error("invalid_score_threshold");

    const activeCollections = new Set(collections
      .filter(c => c?.enabled !== false && c?.display?.hidden !== true &&
        (c?.display?.profile === profile || !c?.display?.profile))
      .map(c => c.id));
    const manualIDs = new Set(items
      .filter(i => i?.enabled !== false && activeCollections.has(i.collection_id))
      .map(i => i.media_id));
    const auto = [], pending = [], manual = [], rejected = [];
    const seen = new Set();
    const approved = m => {
      const source = mappedSource(m);
      const score = normalizedScore(m, profile);
      if (suppressed(m)) return {ready:false,reason:"not_child_publication_ready",source,score};
      if (score === null) return {ready:false,reason:"score_missing",source,score};
      if (score < threshold) return {ready:false,reason:"below_threshold",source,score};
      if (m.parent_media_id || m.meta?.parent_series) return {ready:false,reason:"nested_media",source,score};
      if (m.meta?.group_kind === "film_franchise" || ["container","unknown","embed_denied"].includes(source))
        return {ready:false,reason:"unverified_or_nonplayable_source",source,score};
      if (!releaseCertified(m, profile)) return {ready:false,reason:"missing_full_release_certification",source,score};
      return {ready:true,reason:"certified",source,score};
    };
    for (const m of media) {
      if (!m?.id || seen.has(m.id) || String(m?.content_kind || "video") !== "video") continue;
      seen.add(m.id);
      const verdict = approved(m);
      const record = {id:m.id, title:String(m.title || ""),score:verdict.score,
        source:verdict.source, reason:verdict.reason};
      // Preserve existing configured collections; do not silently rewrite them.
      if (manualIDs.has(m.id) && !suppressed(m)) {
        manual.push({...record, reason:"existing_manual_shelf"});
        continue;
      }
      if (verdict.ready) auto.push(record);
      else if (verdict.score !== null && verdict.score >= threshold && !suppressed(m)) pending.push(record);
      else rejected.push(record);
    }
    auto.sort((a,b)=>b.score-a.score || a.title.localeCompare(b.title,"ru") || a.id.localeCompare(b.id));
    pending.sort((a,b)=>b.score-a.score || a.title.localeCompare(b.title,"ru") || a.id.localeCompare(b.id));
    return {
      schema:"kids-tv-recommendations-shadow.v1",
      profile,threshold,
      configured_shelf_ids:manual.map(x=>x.id),
      new_auto_approved_ids:auto.map(x=>x.id),
      auto, manual, pending,
      totals:{media_rows_seen:seen.size,manual:manual.length,new_auto_approved:auto.length,
        pending:pending.length,rejected:rejected.length},
      note:"Preview only. Do not publish pending candidates; physical iPad/Xiaomi, exact episode, child suitability and no-block gates mandatory."
    };
  }
  const engine = Object.freeze({snapshot, normalizedScore, mappedSource, suppressed, releaseCertified});
  if (typeof module !== "undefined" && module.exports) module.exports = engine;
  else root.KidsTVRecommendations = engine;
})(typeof globalThis !== "undefined" ? globalThis : this);
