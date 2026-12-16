import moved from "../data/moved-anchors.json";
import { movedSectionUrl } from "./moved-sections";

export function onRouteDidUpdate({ location }) {
  const url = movedSectionUrl(location, moved);
  if (url) {
    window.location.replace(url);
  }
}
