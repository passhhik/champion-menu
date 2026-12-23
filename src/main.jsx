import React from "react";
import {createRoot} from "react-dom/client";
import Editor from "./Editor.jsx";
import "./styles.css";
import {Receipt} from "./PrintMail.jsx";
const receipt=new URLSearchParams(location.search).get("receipt");
createRoot(document.getElementById("root")).render(
  /^[a-f0-9-]{36}$/.test(receipt)?<Receipt id={receipt}/>:<Editor/>
);
