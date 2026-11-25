# State

> **Source**: a paraphrase of <https://refactoring.guru/design-patterns/state>. This file copies no text. The source page has the full explanation and code in 10 languages.

- **Category**: Behavioral

## Intent

An object changes its behavior when its internal state changes. The object seems to change its class.

## Problem

The pattern is closely related to the finite-state machine.

- At each moment, a program is in one of a finite number of states.
- In each state, the program behaves differently. It can go from one state to a different state immediately.
- The current state controls which other states the program can go to. These rules, the transitions, are also finite and set in advance.

Objects can use the same approach. Example: a support ticket is open, assigned, or closed. Its `advance` method behaves differently in each state. In one state it changes the ticket to the next state. In a different state it changes the state only when the current user has a special role. In the last state it does nothing.

Usually a state machine uses many conditional statements, such as `if` or `switch`. They select the behavior from the current state of the object. The state is usually a set of field values of the object.

- More states and state-dependent behaviors make this approach weak. Most methods get very large conditionals that select the behavior for the current state.
- Such code is very difficult to maintain. A change to the transition logic can need changes to the state conditionals in each method.
- The problem usually grows with the project. It is difficult to know all states and transitions during design. Thus a small state machine with few conditionals can become very large and disordered.

## Solution

Create a new class for each possible state of an object. Move all behaviors that are specific to a state into its class.

- The original object, the **context**, keeps a reference to one state object. That object represents the current state. The context gives all work that depends on the state to that object.
- To change the state of the context, replace the active state object with a different state object.
- For this, all state classes must implement one interface, and the context must use the state objects only through it.

This structure can look like [Strategy](strategy.md), but there is one important difference. In State, the states can know about each other and start transitions from one state to a different state. Strategies almost never know about each other.

## Structure

```mermaid
classDiagram
    class Context {
        -state
        +Context(initialState)
        +changeState(state)
        +doThis()
        +doThat()
    }
    class State {
        <<interface>>
        +doThis()
        +doThat()
    }
    class ConcreteStates {
        -context
        +setContext(context)
        +doThis()
        +doThat()
    }
    class Client
    Context o-- State
    State <|.. ConcreteStates
    ConcreteStates --> Context
    Client --> Context
    Client ..> ConcreteStates
    note for Context "Context(initialState):\nthis.state = initialState\nstate.setContext(this)\n\ndoThis():\nstate.doThis()"
    note for ConcreteStates "doThis():\n// A state can start a state\n// transition in the context.\nstate = new OtherState()\ncontext.changeState(state)"
    note for Client "initialState = new ConcreteState()\ncontext = new Context(initialState)\ncontext.doThis()\n// The context or the state object\n// can have changed the current state."
```

Roles:

1. **Context** keeps a reference to one concrete state object. It gives all work that depends on the state to that object. It communicates with the state object through the state interface. It has a public setter that gets a new state object.
2. **State** declares the methods that depend on the state. These methods must be applicable to all concrete states. No state must have useless methods that nothing calls.
3. **Concrete States** implement the state methods in their own way. To prevent duplicated code in similar states, you can add intermediate abstract classes with shared behavior.
   - A state object can keep a reference back to the context. Through this reference, the state can get any necessary data from the context and start state transitions.
4. The context and the concrete states can both set the next state of the context. To do the transition, they replace the state object of the context.

## Sketch

```text
interface TurnstileState
    method insertCoin()
    method push()

class Turnstile                           // Context
    field state: TurnstileState
    constructor()
        changeState(new Locked(this))
    method changeState(s: TurnstileState)
        state = s
    method insertCoin()
        state.insertCoin()
    method push()
        state.push()

class Locked implements TurnstileState
    field turnstile: Turnstile
    method insertCoin()
        turnstile.changeState(new Unlocked(turnstile))
    method push()
        sound("blocked")

class Unlocked implements TurnstileState
    field turnstile: Turnstile
    method insertCoin()
        returnCoin()
    method push()
        turnstile.changeState(new Locked(turnstile))

// Client
gate = new Turnstile()
gate.insertCoin()
gate.push()
```

## Use it when

- An object behaves differently in each state, there are very many states, and the code for each state changes frequently.
  - The pattern moves all code that depends on a state into separate classes. Thus you can add states or change states independently of each other. The cost of maintenance decreases.
- A class contains very large conditionals that change its behavior from the current values of its fields.
  - The pattern moves the branches of these conditionals into methods of the applicable state classes. You can also remove temporary fields and helper methods for the state code from the main class.
- A state machine that uses conditionals has much duplicated code in similar states and transitions.
  - The pattern lets you make hierarchies of state classes. Move the shared code into abstract base classes to decrease duplication.

## How to implement

1. Decide which class is the context. It can be an existing class that already has the state-dependent code. It can be a new class, if the state-dependent code is in many classes.
2. Declare the state interface. It can copy all methods of the context. But include only the methods that can have state-specific behavior.
3. For each real state, create a class that implements the state interface. Find all code for that state in the methods of the context. Move it into the new class.
   - The moved code can use private members of the context. Some workarounds:
     - Make these fields or methods public.
     - Make the moved behavior a public method of the context. The state class calls that method. This way is not clean but fast, and you can fix it later.
     - Put the state classes in the context class as nested classes, if your language supports them.
4. Give the context class a field whose type is the state interface. Add a public setter that replaces the value of that field.
5. Look at the methods of the context again. Replace the empty state conditionals with calls to the applicable methods of the state object.
6. To change the state of the context, create an object of a state class and give it to the context. The context, the states, or the client can do this. The class that creates the state object depends on that concrete state class.

## Benefits

- Single Responsibility Principle: the code for each state is in a separate class.
- Open/Closed Principle: you can add states and not change the existing state classes or the context.
- The code of the context becomes simpler without the large state machine conditionals.

## Costs

- For a state machine with few states, or one that seldom changes, the pattern can be too much.

## Relations

- [Bridge](bridge.md), [State](state.md), [Strategy](strategy.md), and to some degree [Adapter](adapter.md) have very similar structures. All use composition, which gives work to other objects. But they solve different problems. A pattern can also tell other developers which problem the code solves.
- You can think of [State](state.md) as an extension of [Strategy](strategy.md). Both use composition: helper objects do some of the work and thus change the behavior of the context.
  - [Strategy](strategy.md) makes these objects fully independent. They do not know about each other.
  - [State](state.md) permits dependencies between concrete states. A state can change the state of the context at any time.
