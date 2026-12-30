"use client";

import "@xyflow/react/dist/style.css";

import { Handle, Position, ReactFlow, type Node, type NodeProps } from "@xyflow/react";

export type FlowChartStep = {
  id: string;
  /** Baris diagram, mulai 0; kartu dengan stage sama berjajar. */
  stage: number;
  title: string;
  state: "done" | "active" | "hold" | "stopped" | "todo";
  stateLabel: string;
  pic: string;
  details: string[];
};

type StepNode = Node<FlowChartStep & { height: number }, "step">;

const WIDTH = 260;
const GAP_X = 20;
const GAP_Y = 48;

function Step({ data }: NodeProps<StepNode>) {
  return (
    <div className={`flow-step ${data.state}`} style={{ width: WIDTH, height: data.height }}>
      <Handle type="target" position={Position.Top} isConnectable={false} />
      <div className="flow-step-head">
        <span className="flow-step-title">{data.title}</span>
        <span className="flow-step-state">{data.stateLabel}</span>
      </div>
      <strong>{data.pic}</strong>
      {data.details.map((d) => <p key={d}>{d}</p>)}
      <Handle type="source" position={Position.Bottom} isConnectable={false} />
    </div>
  );
}

const nodeTypes = { step: Step };

const lines = (text: string, perLine: number) => Math.ceil(text.length / perLine);

/** Perkiraan tinggi isi kartu; jumlah huruf per baris sengaja kecil supaya teks tidak terpotong. */
const heightOf = (s: FlowChartStep) => 50 + 18 * lines(s.pic, 28) + s.details.reduce((sum, d) => sum + 4 + 14 * lines(d, 32), 0);

/** Diagram tahapan vertikal (hanya baca); antar baris tersambung dari atas ke bawah. */
export function FlowChart({ steps }: { steps: FlowChartStep[] }) {
  const stages = [...new Set(steps.map((s) => s.stage))].map((stage) => steps.filter((s) => s.stage === stage));
  const nodes: StepNode[] = [];
  let y = 0;
  for (const row of stages) {
    // Kartu sebaris disamakan tingginya supaya garis sambungnya lurus.
    const height = Math.max(...row.map(heightOf));
    row.forEach((s, i) => {
      nodes.push({ id: s.id, type: "step", data: { ...s, height }, position: { x: (i - (row.length - 1) / 2) * (WIDTH + GAP_X), y } });
    });
    y += height + GAP_Y;
  }
  const edges = stages.slice(1).flatMap((row, i) =>
    stages[i].flatMap((from) =>
      row.map((to) => ({
        id: `${from.id}>${to.id}`,
        source: from.id,
        target: to.id,
        type: "smoothstep",
        animated: to.state === "active",
        className: from.state === "done" && to.state !== "todo" ? "flow-passed" : undefined,
      })),
    ),
  );

  return (
    <div className="flow-chart">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        fitView
        fitViewOptions={{ maxZoom: 1 }}
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable={false}
        zoomOnScroll={false}
        preventScrolling={false}
        proOptions={{ hideAttribution: true }}
      />
    </div>
  );
}
