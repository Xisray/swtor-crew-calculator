import { solve } from "./engine";
self.onmessage = ({ data }) => {
  try {
    self.postMessage(solve(data.profile, data.data, data.samples));
  } catch {
    self.postMessage(null);
  }
};
