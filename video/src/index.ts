// The prototype's stylesheet, then the setup the prototype needs before any of it is loaded.
import "./style.css";
import "./setup/version";
import "./setup/fonts";
import "./setup/measure";

import { registerRoot } from "remotion";
import { RemotionRoot } from "./Root";

registerRoot(RemotionRoot);
