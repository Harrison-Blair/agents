# Iterator

> **Source**: a paraphrase of <https://refactoring.guru/design-patterns/iterator>. This file copies no text. The source page has the full explanation and code in 10 languages.

- **Category**: Behavioral

## Intent

Go through the elements of a collection and do not show how the collection keeps them internally. The internal form can be a list, a stack, a tree, or a different structure.

## Problem

A collection holds a group of objects. Most collections keep their elements in simple lists. Some use stacks, trees, graphs, or other complex structures.

Each collection must give other code a way to get its elements. That way must reach each element and not visit the same elements again and again.

For a list, a loop is sufficient. For a complex structure, such as a tree, the necessary order can change. You can need depth-first traversal now, breadth-first traversal later, and random access after that.

- Each new traversal algorithm in the collection makes its main task less clear. Its main task is to store data efficiently.
- Some algorithms fit only one application. They do not belong in a general collection class.
- The client possibly does not care how a collection stores its elements. But each collection gives access in a different way. Thus the client must depend on the specific collection classes.

## Solution

Put the code that goes through a collection into a separate object, the iterator.

- An iterator implements one traversal algorithm.
- An iterator also keeps all details of its traversal, for example its position and the count of remaining elements. Thus many iterators can go through one collection simultaneously and independently.
- Usually an iterator has one main method that gets the next element. The client calls this method until it returns nothing. Then no elements remain.

All iterators implement one interface. Thus the client code works with any collection type and any traversal algorithm that has a suitable iterator. For a special traversal, you add a new iterator class. You do not change the collection or the client.

## Structure

```mermaid
classDiagram
    class Client
    class Iterator {
        <<interface>>
        +getNext()
        +hasMore() bool
    }
    class IterableCollection {
        <<interface>>
        +createIterator() Iterator
    }
    class ConcreteIterator {
        -collection: ConcreteCollection
        -iterationState
        +ConcreteIterator(c: ConcreteCollection)
        +getNext()
        +hasMore() bool
    }
    class ConcreteCollection {
        +createIterator() Iterator
    }
    Client --> Iterator
    Client --> IterableCollection
    IterableCollection ..> Iterator
    Iterator <|.. ConcreteIterator
    IterableCollection <|.. ConcreteCollection
    ConcreteIterator --> ConcreteCollection
    ConcreteCollection --> ConcreteIterator
```

Roles:

1. **Iterator** declares the operations that a traversal needs. Examples are to get the next element, to get the current position, and to start the iteration again.
2. **Concrete Iterators** implement specific traversal algorithms. Each iterator object keeps its own progress. Thus many iterators can go through one collection independently.
3. **Collection** declares one or more methods that return iterators that are compatible with the collection. The return type of these methods must be the iterator interface. Then the concrete collections can return different types of iterators.
4. **Concrete Collections** return a new object of a specific concrete iterator class for each request from the client. The other code of the collection is also in this class. The diagram does not show it, because it is not part of the pattern.
5. **Client** uses collections and iterators only through their interfaces. Thus the client does not depend on concrete classes, and one client can use different collections and iterators.
   - Usually the client gets iterators from collections and does not create them. But in some cases the client creates an iterator directly, for example a special iterator that the client defines.

## Sketch

```text
interface Cursor
    method hasMore(): bool
    method next(): Station

interface StationNetwork
    method createCursor(): Cursor

class RailLine implements StationNetwork
    field stations: array of Station
    method createCursor(): Cursor
        return new NorthboundCursor(this)

class NorthboundCursor implements Cursor
    field line: RailLine
    field index = 0
    constructor(line)
        this.line = line
    method hasMore(): bool
        return index < line.stations.length
    method next(): Station
        station = line.stations[index]
        index = index + 1
        return station

// Client: it knows only the two interfaces.
method printTimetable(network: StationNetwork)
    cursor = network.createCursor()
    while cursor.hasMore()
        print(cursor.next().name)
```

## Use it when

- Your collection has a complex internal data structure, and you want to hide that complexity from clients for convenience or for security.
  - The iterator gives the client a few simple methods to get the elements. It also keeps the collection safe from careless or malicious actions, which direct access would permit.
- You want less duplicated traversal code in your application.
  - The code of complex iteration algorithms is usually large. In the business logic, it can make the purpose of the code less clear and the code more difficult to maintain. Iterators can make the application code smaller and clearer.
- Your code must go through different data structures, or you do not know their types in advance.
  - The pattern gives general interfaces for collections and iterators. Code that uses these interfaces works with any collection and iterator that implement them.

## How to implement

1. Declare the iterator interface. It must have a method that gets the next element of a collection.
   - For convenience, you can add other methods. Examples: get the previous element, get the current position, and check if the iteration is complete.
2. Declare the collection interface with a method that returns iterators. The return type is the iterator interface.
   - If you will have different groups of iterators, you can declare more methods of this type.
3. Write a concrete iterator class for each collection that iterators must go through. Link each iterator object to one collection object. Usually the constructor of the iterator makes this link.
4. Make your collection classes implement the collection interface. Each collection gives the client an easy way to create the applicable iterators. The collection gives itself to the constructor of the iterator to make the link.
5. Find the traversal code in the client. Replace it with iterators. The client gets a new iterator each time it must go through the collection elements.

## Benefits

- Single Responsibility Principle: you move large traversal algorithms into separate classes. Thus the client code and the collections become simpler.
- Open/Closed Principle: you can give new types of collections and iterators to existing code and not break it.
- Each iterator keeps its own iteration state. Thus you can go through one collection in parallel.
- For the same reason, you can pause an iteration and continue it later.

## Costs

- If your application uses only simple collections, the pattern can be too much.
- For some special collections, an iterator can be less efficient than direct access to the elements.

## Relations

- You can use [Iterator](iterator.md) objects to go through [Composite](composite.md) trees.
- With [Iterator](iterator.md), [Factory Method](factory-method.md) lets each collection subclass return its own type of iterator. That iterator is compatible with the collection.
- With [Iterator](iterator.md), [Memento](memento.md) can record the current iteration state and restore it if necessary.
- With [Iterator](iterator.md), [Visitor](visitor.md) can go through a complex data structure and do an operation on its elements, even if the elements have different classes.
