import ReactJson from "react18-json-view";


export default function JsonViewer({ data }) {
  return (
    <ReactJson
  src={data}
  theme="ocean"
  collapsed={1}
/>
  );
}
