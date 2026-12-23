import type { WorkflowTypeSpec } from "../api/client";
import { workflowTypeSignature } from "../workflowTypeSpec";
import type { TypeDefinition } from "./definitions";

interface TypeUsage {
  workflowId: string;
  workflowName: string;
  nodeId: string;
  nodeTitle: string;
  direction: "input" | "output";
  portId: string;
  portLabel: string;
}

interface TypeLibraryWorkflowPort {
  id: string;
  label: string;
  valueType: WorkflowTypeSpec;
}

interface TypeLibraryWorkflowNode {
  id: string;
  data: {
    title: string;
    inputs: TypeLibraryWorkflowPort[];
    outputs: TypeLibraryWorkflowPort[];
  };
}

interface TypeLibraryWorkflow {
  id: string;
  name: string;
  nodes: TypeLibraryWorkflowNode[];
}

export interface TypeLibraryWorkflowLibrary {
  workflows: TypeLibraryWorkflow[];
}

export function collectDefinitionUsage(definitions: TypeDefinition[]): {
  uses: Map<string, string[]>;
  usedBy: Map<string, string[]>;
} {
  const names = definitions.map((definition) => definition.name);
  const uses = new Map<string, string[]>();
  const usedBy = new Map<string, string[]>();

  for (const definition of definitions) {
    const references = names.filter((name) => name !== definition.name && sourceReferencesName(definition.source, name));
    uses.set(definition.name, references);
    for (const reference of references) {
      const current = usedBy.get(reference) ?? [];
      usedBy.set(reference, [...current, definition.name]);
    }
  }

  for (const name of names) {
    if (!usedBy.has(name)) {
      usedBy.set(name, []);
    }
  }

  return { uses, usedBy };
}

function sourceReferencesName(source: string, name: string): boolean {
  return new RegExp(`\\b${escapeRegExp(name)}\\b`).test(source);
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function collectWorkflowUsage(
  definitions: TypeDefinition[],
  workflowLibrary: TypeLibraryWorkflowLibrary,
): Map<string, TypeUsage[]> {
  const bySignature = new Map<string, string[]>();
  for (const definition of definitions) {
    const signature = workflowTypeSignature(definition.spec);
    bySignature.set(signature, [...(bySignature.get(signature) ?? []), definition.name]);
  }

  const usages = new Map<string, TypeUsage[]>();
  for (const workflow of workflowLibrary.workflows) {
    for (const node of workflow.nodes) {
      const ports = [
        ...node.data.inputs.map((port) => ({ port, direction: "input" as const })),
        ...node.data.outputs.map((port) => ({ port, direction: "output" as const })),
      ];
      for (const { port, direction } of ports) {
        const names = bySignature.get(workflowTypeSignature(port.valueType)) ?? [];
        for (const name of names) {
          usages.set(name, [
            ...(usages.get(name) ?? []),
            {
              workflowId: workflow.id,
              workflowName: workflow.name,
              nodeId: node.id,
              nodeTitle: node.data.title,
              direction,
              portId: port.id,
              portLabel: port.label,
            },
          ]);
        }
      }
    }
  }
  return usages;
}
